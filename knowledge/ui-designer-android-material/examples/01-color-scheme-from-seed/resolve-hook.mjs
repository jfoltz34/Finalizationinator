// @material/material-color-utilities 0.4.0 ships some extensionless relative
// imports ("./dynamic_scheme") that Node's ESM resolver rejects. Retry with ".js".
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
      return next(specifier + '.js', context);
    }
    throw err;
  }
}
