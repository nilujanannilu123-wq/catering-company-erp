// Parses ?page=&limit=&sort=&dir= with a whitelist of sortable columns.
function pageParams(query, sortable, defaultSort) {
  const page = Math.max(parseInt(query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(query.limit) || 20, 1), 100);
  const sort = sortable.includes(query.sort) ? query.sort : defaultSort;
  const dir = String(query.dir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  return { page, limit, offset: (page - 1) * limit, sort, dir };
}
module.exports = { pageParams };
