'use strict';

/**
 * Tickets belong to ONE conference, by the same rules as extras and add-ons in
 * the two migrations before this one: 2026 keeps the original record, every
 * other linked or sold-in conference gets a copy, and past attendees and
 * contestants follow their own year's copy. Runs after the extras migration,
 * so each extra already has one conference and its Included / Excluded
 * tickets can be pointed at that conference's tickets.
 * Old links stay in the BACKUP tables. Any count mismatch rolls the data back.
 */
const { pickOwner, newDocumentId } = require('./2026.12.22T00.00.00.conference-extras-one-conference.js');

const TICKETS = 'conference_tickets';
const OLD_LINKS = 'conference_tickets_conferences_lnk';
const NEW_LINKS = 'conference_tickets_conference_lnk';
const EXTRA_CONFERENCE = 'conference_extras_conference_lnk';
const EXTRA_TICKETS = ['conference_extras_included_lnk', 'conference_extras_excluded_lnk'];
const BACKUPS = [
  ['backup_20261222_conference_tickets_conferences', OLD_LINKS],
  ['backup_20261222_conference_extras_included', EXTRA_TICKETS[0]],
  ['backup_20261222_conference_extras_excluded', EXTRA_TICKETS[1]],
];
const SALES = ['conference_attendee', 'conference_contestant'].map((owner) => ({
  table: `${owner}s_conference_ticket_lnk`,
  conferenceTable: `${owner}s_conference_lnk`,
  ownerFk: `${owner}_id`,
}));

const pairKey = (ticketId, conferenceId) => `${ticketId}|${conferenceId}`;

const saleRows = async (knex) => {
  const rows = [];
  for (const { table, conferenceTable, ownerFk } of SALES) {
    const found = await knex(`${table} as s`)
      .leftJoin(`${conferenceTable} as l`, `l.${ownerFk}`, `s.${ownerFk}`)
      .select('s.id as id', 's.conference_ticket_id as ticketId', 'l.conference_id as conferenceId');
    for (const row of found) rows.push({ ...row, table });
  }
  return rows;
};

const countPairs = (rows) => {
  const counts = new Map();
  for (const row of rows) {
    const key = `${row.table}|${pairKey(row.ticketId, row.conferenceId)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

const createTables = async (knex) => {
  for (const [backup, source] of BACKUPS) {
    if (!(await knex.schema.hasTable(backup))) {
      await knex.raw('CREATE TABLE ?? AS SELECT * FROM ??', [backup, source]);
    }
  }
  if (await knex.schema.hasTable(NEW_LINKS)) return;
  // Same names Strapi generates, so its schema sync finds nothing to change.
  await knex.schema.createTable(NEW_LINKS, (table) => {
    table.increments('id');
    table.integer('conference_ticket_id').unsigned();
    table.integer('conference_id').unsigned();
    table.double('conference_ticket_ord').unsigned();
    table.index(['conference_ticket_id'], `${NEW_LINKS}_fk`);
    table.index(['conference_id'], `${NEW_LINKS}_ifk`);
    table.index(['conference_ticket_ord'], `${NEW_LINKS}_oifk`);
    table.unique(['conference_ticket_id', 'conference_id'], { indexName: `${NEW_LINKS}_uq` });
    table.foreign('conference_ticket_id', `${NEW_LINKS}_fk`).references('id').inTable(TICKETS).onDelete('CASCADE');
    table.foreign('conference_id', `${NEW_LINKS}_ifk`).references('id').inTable('conferences').onDelete('CASCADE');
  });
};

async function up(knex) {
  if (!(await knex.schema.hasTable(OLD_LINKS))) return;

  await createTables(knex);
  const [{ n: done }] = await knex(NEW_LINKS).count({ n: '*' });
  if (Number(done) > 0) return;

  // MySQL ends the surrounding transaction at the CREATE TABLEs above; open a
  // new one so everything below is all-or-nothing.
  if (knex.client.config.client.startsWith('mysql')) await knex.raw('START TRANSACTION');

  const conferences = new Map(
    (await knex('conferences').select('id', 'year')).map((row) => [row.id, { id: row.id, year: row.year == null ? null : Number(row.year) }])
  );
  const links = await knex(OLD_LINKS).select('conference_ticket_id', 'conference_id', 'conference_ticket_ord');
  const before = await saleRows(knex);

  /** ticketId → (conferenceId → order) */
  const wanted = new Map();
  const want = (ticketId, conferenceId, order) => {
    if (ticketId == null || !conferences.has(conferenceId)) return;
    if (!wanted.has(ticketId)) wanted.set(ticketId, new Map());
    if (!wanted.get(ticketId).has(conferenceId)) wanted.get(ticketId).set(conferenceId, order);
  };
  for (const link of links) want(link.conference_ticket_id, link.conference_id, link.conference_ticket_ord);
  for (const row of before) want(row.ticketId, row.conferenceId, null);

  /** `${ticketId}|${conferenceId}` → the ticket that conference now owns */
  const owned = new Map();
  for (const [ticketId, orders] of wanted) {
    const ticket = await knex(TICKETS).where({ id: ticketId }).first();
    if (!ticket) continue;
    const owner = pickOwner([...orders.keys()].map((id) => conferences.get(id)));
    for (const [conferenceId, order] of orders) {
      let id = ticketId;
      if (conferenceId !== owner.id) {
        const { id: _id, ...fields } = ticket;
        [id] = await knex(TICKETS).insert({ ...fields, document_id: newDocumentId() });
      }
      await knex(NEW_LINKS).insert({ conference_ticket_id: id, conference_id: conferenceId, conference_ticket_ord: order });
      owned.set(pairKey(ticketId, conferenceId), id);
    }
  }

  const ticketFor = (ticketId, conferenceId) => owned.get(pairKey(ticketId, conferenceId));

  // Attendees and contestants, grouped so each target is one UPDATE per table.
  const moves = new Map();
  for (const row of before) {
    const target = ticketFor(row.ticketId, row.conferenceId);
    if (target == null || target === row.ticketId) continue;
    const key = `${row.table}|${target}`;
    if (!moves.has(key)) moves.set(key, []);
    moves.get(key).push(row.id);
  }
  for (const [key, ids] of moves) {
    const [table, target] = key.split('|');
    for (let i = 0; i < ids.length; i += 500) {
      await knex(table).whereIn('id', ids.slice(i, i + 500)).update({ conference_ticket_id: Number(target) });
    }
  }

  // An extra can only be included with (or excluded from) its own conference's
  // tickets; a link to a ticket that conference never had meant nothing.
  for (const table of EXTRA_TICKETS) {
    const rows = await knex(`${table} as t`)
      .join(`${EXTRA_CONFERENCE} as l`, 'l.conference_extra_id', 't.conference_extra_id')
      .select('t.id as id', 't.conference_ticket_id as ticketId', 'l.conference_id as conferenceId');
    for (const row of rows) {
      const target = ticketFor(row.ticketId, row.conferenceId);
      if (target == null) await knex(table).where({ id: row.id }).del();
      else if (target !== row.ticketId) await knex(table).where({ id: row.id }).update({ conference_ticket_id: target });
    }
  }

  // Prove it: every event/year still has exactly the sales it had.
  const after = countPairs(await saleRows(knex));
  const expected = countPairs(
    before.map((row) => ({ ...row, ticketId: ticketFor(row.ticketId, row.conferenceId) ?? row.ticketId }))
  );
  const mismatch = [...new Set([...expected.keys(), ...after.keys()])].filter(
    (key) => expected.get(key) !== after.get(key)
  );
  if (mismatch.length > 0) {
    throw new Error(`conference tickets migration: sales counts changed for ${mismatch.join(', ')}`);
  }
}

module.exports = { up };
