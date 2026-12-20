const PARTS = ['params', 'query', 'body'];

/**
 * Validates request parts with zod schemas and stores the parsed values in
 * req.validated.{params,query,body}. It never writes req.query, which is a
 * getter in Express 5. A failed parse throws a ZodError; Express 5 forwards it
 * to errorHandler, which answers 400.
 *
 * @param {{ params?: import('zod').ZodType, query?: import('zod').ZodType, body?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const validated = {};
    for (const part of PARTS) {
      if (schemas[part]) {
        // req.body is undefined when no JSON was sent; treat it as {} so the
        // client gets per-field errors rather than one "expected object".
        validated[part] = schemas[part].parse(req[part] ?? {});
      }
    }
    req.validated = validated;
    next();
  };
}
