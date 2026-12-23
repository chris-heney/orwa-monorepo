'use strict';

/**
 * Registration add-ons (Water Taste Test) belong to ONE conference, for the
 * same reason and by the same rules as extras in the migration before this
 * one: 2026 keeps the original record, every other linked or sold-in
 * conference gets a copy, and past purchases follow their own year's copy.
 * The old links stay in BACKUP_TABLE. Any count mismatch rolls the data back.
 */
const { pickOwner, copiedStock, newDocumentId } = require('./2026.12.22T00.00.00.conference-extras-one-conference.js');

const ADDONS = 'registration_addons';
const OLD_LINKS = 'registration_addons_conferences_lnk';
const NEW_LINKS = 'registration_addons_conference_lnk';
const BACKUP_TABLE = 'backup_20261222_registration_addons_conferences';
const PURCHASE_LINKS = 'components_conference_line_items_addon_lnk';

const pairKey = (addonId, conferenceId) => `${addonId}|${conferenceId}`;

const purchaseRows = (knex) =>
  knex(`${PURCHASE_LINKS} as i`)
    .join('conference_registrations_cmps as c', 'c.cmp_id', 'i.line_items_id')
    .leftJoin('conference_registrations_conference_lnk as l', 'l.conference_registration_id', 'c.entity_id')
    .where('c.component_type', 'conference.line-items')
    .select('i.id as id', 'i.registration_addon_id as addonId', 'l.conference_id as conferenceId');

const countPairs = (rows) => {
  const counts = new Map();
  for (const row of rows) {
    const key = pairKey(row.addonId, row.conferenceId);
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
    table.integer('registration_addon_id').unsigned();
    table.integer('conference_id').unsigned();
    table.double('registration_addon_ord').unsigned();
    table.index(['registration_addon_id'], `${NEW_LINKS}_fk`);
    table.index(['conference_id'], `${NEW_LINKS}_ifk`);
    table.index(['registration_addon_ord'], `${NEW_LINKS}_oifk`);
    table.unique(['registration_addon_id', 'conference_id'], { indexName: `${NEW_LINKS}_uq` });
    table.foreign('registration_addon_id', `${NEW_LINKS}_fk`).references('id').inTable(ADDONS).onDelete('CASCADE');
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
  const links = await knex(OLD_LINKS).select('registration_addon_id', 'conference_id', 'registration_addon_ord');
  const before = await purchaseRows(knex);
  const sold = countPairs(before);

  /** addonId → (conferenceId → order) */
  const wanted = new Map();
  const want = (addonId, conferenceId, order) => {
    if (addonId == null || !conferences.has(conferenceId)) return;
    if (!wanted.has(addonId)) wanted.set(addonId, new Map());
    if (!wanted.get(addonId).has(conferenceId)) wanted.get(addonId).set(conferenceId, order);
  };
  for (const link of links) want(link.registration_addon_id, link.conference_id, link.registration_addon_ord);
  for (const row of before) want(row.addonId, row.conferenceId, null);

  const expected = new Map(sold);
  for (const [addonId, orders] of wanted) {
    const addon = await knex(ADDONS).where({ id: addonId }).first();
    if (!addon) continue;
    const owner = pickOwner([...orders.keys()].map((id) => conferences.get(id)));
    const soldByOwner = sold.get(pairKey(addonId, owner.id)) ?? 0;
    for (const [conferenceId, order] of orders) {
      let id = addonId;
      if (conferenceId !== owner.id) {
        const { id: _id, ...fields } = addon;
        [id] = await knex(ADDONS).insert({
          ...fields,
          document_id: newDocumentId(),
          max_qty: copiedStock(addon.max_qty, soldByOwner, conferences.get(conferenceId).year),
        });
        const purchases = before.filter((row) => row.addonId === addonId && row.conferenceId === conferenceId);
        if (purchases.length > 0) {
          await knex(PURCHASE_LINKS)
            .whereIn('id', purchases.map((row) => row.id))
            .update({ registration_addon_id: id });
          expected.delete(pairKey(addonId, conferenceId));
          expected.set(pairKey(id, conferenceId), purchases.length);
        }
      }
      await knex(NEW_LINKS).insert({ registration_addon_id: id, conference_id: conferenceId, registration_addon_ord: order });
    }
  }

  // Prove it: every event/year still has exactly the purchases it had.
  const after = countPairs(await purchaseRows(knex));
  const mismatch = [...new Set([...expected.keys(), ...after.keys()])].filter(
    (key) => expected.get(key) !== after.get(key)
  );
  if (mismatch.length > 0) {
    throw new Error(`registration add-ons migration: purchase counts changed for ${mismatch.join(', ')}`);
  }
}

module.exports = { up };
