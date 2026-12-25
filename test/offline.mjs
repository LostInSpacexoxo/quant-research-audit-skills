// Cover axios/http(s), TLS and Node fetch/undici at their shared TCP boundary.
import { Socket } from 'node:net';
import { syncBuiltinESMExports } from 'node:module';
const connect = Socket.prototype.connect;
Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === 'object' ? first.host : args[1];
  if (!['127.0.0.1', '::1'].includes(host))
    throw new Error('External network blocked by offline test runner');
  return connect.apply(this, args);
};
syncBuiltinESMExports();
