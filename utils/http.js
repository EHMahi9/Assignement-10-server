export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export function pick(body, fields) {
  return Object.fromEntries(
    fields.filter((key) => Object.hasOwn(body, key)).map((key) => [key, body[key]]),
  );
}
export function handler(action, status = 200) {
  return async (req, res, next) => {
    try {
      const result = await action(req);
      if (result.redirect) return res.redirect(result.redirect);
      res.status(status).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };
}
