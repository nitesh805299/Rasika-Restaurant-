function validate(schema, target = 'body') {
  return (req, res, next) => {
    const r = schema.safeParse(req[target]);
    if (!r.success) {
      const issues = r.error.issues.map((i) => ({ field: i.path.join('.') || target, message: i.message }));
      return res.status(400).json({ error: issues[0]?.message || 'Invalid input.', details: issues });
    }
    req[target] = r.data;
    next();
  };
}

module.exports = { validate };
