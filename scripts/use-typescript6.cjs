// Preload (`node --require ./scripts/use-typescript6.cjs ...`) for tools that
// need the JavaScript TypeScript compiler API (Nest CLI + @nestjs/swagger
// plugin, ts-node). `typescript@7` (native `tsc`) no longer ships that API, so
// route `require('typescript')` to the `typescript6` alias
// (npm:@typescript/typescript6) for those processes only.
const Module = require('node:module');

const originalResolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request === 'typescript') {
    request = 'typescript6';
  }
  return originalResolveFilename.call(this, request, ...args);
};
