'use strict';

const parameters = require('./openapi.json').paths['/api/v1/deals'].get.parameters;
const orders = {
  'price-asc': 'price ASC, d.id ASC',
  'price-desc': 'price DESC, d.id ASC',
  savings: 'savings DESC, price ASC, d.id ASC'
};

function parseDeals(url) {
  const start = url.indexOf('?');
  const raw = start < 0 ? '' : url.slice(start + 1);
  // URLSearchParams silently replaces invalid UTF-8. Reject it before filtering.
  try { decodeURIComponent(raw); } catch { return null; }
  const params = new URLSearchParams('?' + raw);
  const options = {};
  for (const {name, schema} of parameters) {
    const values = params.getAll(name);
    if (values.length > 1) return null;
    params.delete(name);
    let value = values[0] ?? schema.default;
    if (schema.type === 'integer') {
      if (!/^[0-9]+$/.test(value)) return null;
      value = Number(value);
      if (value < schema.minimum || value > schema.maximum || value % (schema.multipleOf ?? 1)) return null;
    } else if (!value.trim() || value.includes('\0') || (schema.enum && !schema.enum.includes(value))) {
      return null;
    }
    options[name] = value;
  }
  return params.size ? null : options;
}

async function listDeals(query, options) {
  const {district, cinema, type, day, identity, budget, sort, page, pageSize} = options;
  if (!Object.hasOwn(orders, sort)) throw Error('Unsupported order');
  const values = [budget];
  const conditions = ['price <= $1'];
  for (const [column, value] of [['district', district], ['cinema', cinema], ['type', type]]) {
    if (value !== 'all') conditions.push(column + ' = $' + values.push(value));
  }
  for (const [column, value] of [['day_type', day], ['identity_type', identity]]) {
    if (value !== 'all') conditions.push(column + " IN ('all', $" + values.push(value) + ')');
  }
  const from = ' FROM cinedeal_api.deals d WHERE ' + conditions.join(' AND ');
  // Count separately in the same repeatable-read snapshot so empty pages retain the total.
  const {rows: [{total}]} = await query('SELECT count(*)::int AS total' + from, values);
  const offset = (page - 1) * pageSize;
  const meta = {page, pageSize, total, totalPages: Math.ceil(total / pageSize), sort};
  if (offset >= total) return {data: [], meta};
  const fields = `SELECT d.id::text AS id, cinema, cinema_name AS "cinemaName", district,
    type, title, conditions AS "condition", original, price, savings, day_type AS day,
    identity_type AS identity, 'none' AS card, source_url AS source,
    to_char(checked_at,'YYYY-MM-DD') AS checked, validity_note AS validity`;
  const sql = fields + from + ' ORDER BY ' + orders[sort] +
    ' LIMIT $' + (values.length + 1) + ' OFFSET $' + (values.length + 2);
  const {rows: data} = await query(sql, [...values, pageSize, offset]);
  return {data, meta};
}

module.exports = {parseDeals, listDeals};
