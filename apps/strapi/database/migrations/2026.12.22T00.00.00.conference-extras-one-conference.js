'use strict';

/**
 * Extras belong to ONE conference (one event in one year) instead of being
 * shared by several years, so a price or stock change in 2027 can never
 * rewrite 2026.
 *
 * Runs before Strapi's schema sync, which afterwards drops the old
 * many-to-many table. For every (extra, conference) pair that was linked OR
 * actually sold:
 *   - the 2026 conference keeps the original record and its id;
 *   - every other conference gets a copy (prices, options, tickets, icon) and
 *     its own past purchases are re-pointed at that copy.
 * The old links stay in BACKUP_TABLE. Any count mismatch rolls the data back.
 */
const { randomBytes } = require('node:crypto');

const BASE_YEAR = 2026;
const EXTRAS = 'conference_extras';
const OLD_LINKS = 'conference_extras_conferences_lnk';
const NEW_LINKS = 'conference_extras_conference_lnk';
const BACKUP_TABLE = 'backup_20261222_conference_extras_conferences';
const EXTRA_UID = 'api::conference-extra.conference-extra';

/** Every place a purchase points at an extra: owner record → component → extra. */
const PURCHASES = [
  ['conference_attendees', 'conference_attendee_id', 'shared.field-meta'],
  ['conference_booths', 'conference_booth_id', 'shared.field-meta'],
  ['conference_contestants', 'conference_contestant_id', 'shared.field-meta'],
  ['conference_registrations', 'conference_registration_id', 'conference.line-items'],
].map(([owner, ownerFk, component]) => ({
  owner,
  ownerFk,
  component,
  itemTable:
    component === 'shared.field-meta'
      ? 'components_shared_field_metas_item_lnk'
      : 'components_conference_line_items_item_lnk',
  itemFk: component === 'shared.field-meta' ? 'field_meta_id' : 'line_items_id',
}));

const pairKey = (extraId, conferenceId) => `${extraId}|${conferenceId}`;

/** The conference that keeps the original: 2026's, else the newest year. */
const pickOwner = (conferences) =>
  [...conferences].sort(
    (a, b) =>
      Number(b.year === BASE_YEAR) - Number(a.year === BASE_YEAR) ||
      (b.year ?? 0) - (a.year ?? 0) ||
      a.id - b.id
  )[0];

/**
 * Stock for a copy. A later year opens with what the base year opened with
 * (left + sold). An earlier year's stock was never recorded, so it is unknown.
 */
const copiedStock = (left, soldInBaseYear, year) =>
  left == null || year == null || year <= BASE_YEAR ? null : Math.max(0, left + soldInBaseYear);

/** Starts with a letter, as Strapi's do: it runs parseInt on relation ids, so "6nkv…" would mean row 6. */
const newDocumentId = () => {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(randomBytes(24), (byte, i) => alphabet[byte % (i === 0 ? 26 : 36)]).join('');
};

const purchaseRows = async (knex) => {
  const rows = [];
  for (const source of PURCHASES) {
    const found = await knex(`${source.owner}_cmps as c`)
      .join(`${source.itemTable} as i`, `i.${source.itemFk}`, 'c.cmp_id')
      .leftJoin(`${source.owner}_conference_lnk as l`, `l.${source.ownerFk}`, 'c.entity_id')
      .where('c.component_type', source.component)
      .select('i.id as id', 'i.conference_extra_id as extraId', 'l.conference_id as conferenceId');
    for (const row of found) rows.push({ ...row, itemTable: source.itemTable });
  }
  return rows;
};

const countPairs = (rows) => {
  const counts = new Map();
  for (const row of rows) {
    const key = pairKey(row.extraId, row.conferenceId);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

const createTables = async (knex) => {
  if (!(await knex.schema.hasTable(BACKUP_TABLE))) {
    await knex.raw('CREATE TABLE ?? AS SELECT * FROM ??', [BACKUP_TABLE, OLD_LINKS]);
  }
  if (await knex.schema.hasTable(NEW_LINKS)) return;
  // Same names Strapi generates, so its schema sync finds nothing to change.
  await knex.schema.createTable(NEW_LINKS, (table) => {
    table.increments('id');
    table.integer('conference_extra_id').unsigned();
    table.integer('conference_id').unsigned();
    table.double('conference_extra_ord').unsigned();
    table.index(['conference_extra_id'], `${NEW_LINKS}_fk`);
    table.index(['conference_id'], `${NEW_LINKS}_ifk`);
    table.index(['conference_extra_ord'], `${NEW_LINKS}_oifk`);
    table.unique(['conference_extra_id', 'conference_id'], { indexName: `${NEW_LINKS}_uq` });
    table.foreign('conference_extra_id', `${NEW_LINKS}_fk`).references('id').inTable(EXTRAS).onDelete('CASCADE');
    table.foreign('conference_id', `${NEW_LINKS}_ifk`).references('id').inTable('conferences').onDelete('CASCADE');
  });
};

const copyRows = async (knex, table, where, changes) => {
  const rows = await knex(table).where(where);
  for (const { id: _id, ...row } of rows) await knex(table).insert({ ...row, ...changes });
};

async function up(knex) {
  if (!(await knex.schema.hasTable(OLD_LINKS))) return;

  await createTables(knex);
  const [{ n: done }] = await knex(NEW_LINKS).count({ n: '*' });
  if (Number(done) > 0) return;

  // MySQL ends the surrounding transaction at the CREATE TABLEs above; open a
  // new one so everything below is all-or-nothing.
  if (knex.client.config.client.startsWith('mysql')) await knex.raw('START TRANSACTION');

  // The per-year conference migration generated some ids that start with a
  // digit; saving anything linked to those conferences fails.
  for (const { id } of await knex('conferences').where('document_id', '<', 'a').select('id')) {
    await knex('conferences').where({ id }).update({ document_id: newDocumentId() });
  }

  const conferences = new Map(
    (await knex('conferences').select('id', 'year')).map((row) => [row.id, { id: row.id, year: row.year == null ? null : Number(row.year) }])
  );
  const links = await knex(OLD_LINKS).select('conference_extra_id', 'conference_id', 'conference_extra_ord');
  const before = await purchaseRows(knex);
  const sold = countPairs(before);

  /** extraId → (conferenceId → order) */
  const wanted = new Map();
  const want = (extraId, conferenceId, order) => {
    if (extraId == null || !conferences.has(conferenceId)) return;
    if (!wanted.has(extraId)) wanted.set(extraId, new Map());
    if (!wanted.get(extraId).has(conferenceId)) wanted.get(extraId).set(conferenceId, order);
  };
  for (const link of links) want(link.conference_extra_id, link.conference_id, link.conference_extra_ord);
  for (const row of before) want(row.extraId, row.conferenceId, null);

  /** `${extraId}|${conferenceId}` → the extra that conference now owns */
  const owned = new Map();
  for (const [extraId, orders] of wanted) {
    const extra = await knex(EXTRAS).where({ id: extraId }).first();
    if (!extra) continue;
    const owner = pickOwner([...orders.keys()].map((id) => conferences.get(id)));
    const soldByOwner = sold.get(pairKey(extraId, owner.id)) ?? 0;
    for (const [conferenceId, order] of orders) {
      let id = extraId;
      if (conferenceId !== owner.id) {
        const { id: _id, ...fields } = extra;
        for (const [column, value] of Object.entries(fields)) {
          // mysql2 parses JSON columns; write them back as text.
          if (value && typeof value === 'object' && !(value instanceof Date)) fields[column] = JSON.stringify(value);
        }
        [id] = await knex(EXTRAS).insert({
          ...fields,
          document_id: newDocumentId(),
          max_qty: copiedStock(extra.max_qty, soldByOwner, conferences.get(conferenceId).year),
        });
        for (const table of ['conference_extras_included_lnk', 'conference_extras_excluded_lnk']) {
          await copyRows(knex, table, { conference_extra_id: extraId }, { conference_extra_id: id });
        }
        await copyRows(
          knex,
          'files_related_mph',
          { related_id: extraId, related_type: EXTRA_UID },
          { related_id: id }
        );
      }
      await knex(NEW_LINKS).insert({ conference_extra_id: id, conference_id: conferenceId, conference_extra_ord: order });
      owned.set(pairKey(extraId, conferenceId), id);
    }
  }

  // Re-point purchases, grouped so each target is one UPDATE per table.
  const moves = new Map();
  for (const row of before) {
    const target = owned.get(pairKey(row.extraId, row.conferenceId));
    if (target == null || target === row.extraId) continue;
    const key = `${row.itemTable}|${target}`;
    if (!moves.has(key)) moves.set(key, []);
    moves.get(key).push(row.id);
  }
  for (const [key, ids] of moves) {
    const [table, target] = key.split('|');
    for (let i = 0; i < ids.length; i += 500) {
      await knex(table).whereIn('id', ids.slice(i, i + 500)).update({ conference_extra_id: Number(target) });
    }
  }

  // Prove it: every event/year still has exactly the purchases it had.
  const after = countPairs(await purchaseRows(knex));
  const expected = new Map();
  for (const [key, count] of sold) {
    const [, conferenceId] = key.split('|');
    const target = owned.get(key);
    expected.set(target == null ? key : pairKey(target, conferenceId), count);
  }
  const mismatch = [...new Set([...expected.keys(), ...after.keys()])].filter(
    (key) => expected.get(key) !== after.get(key)
  );
  if (mismatch.length > 0) {
    throw new Error(`conference extras migration: purchase counts changed for ${mismatch.join(', ')}`);
  }
}

module.exports = { up, pickOwner, copiedStock, newDocumentId };
