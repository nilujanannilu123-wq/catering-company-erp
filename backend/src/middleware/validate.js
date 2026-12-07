// validate(schema) parses req.body with a zod schema and replaces it with clean data.
module.exports = schema => (req, res, next) => {
  try { req.body = schema.parse(req.body); next(); }
  catch (e) { next(e); }
};
