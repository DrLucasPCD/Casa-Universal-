import {subscribe} from 'node:diagnostics_channel';

// Amazon's HTTPS page is served on HTTP loopback by alexa-cookie2.
// Safari otherwise upgrades relative form submissions to a nonexistent TLS listener.
export function localPolicy(value) {
  const policies = Array.isArray(value) ? value : [value];
  return policies.map(policy => policy.split(';')
    .filter(rule => !/^\s*upgrade-insecure-requests\s*$/i.test(rule))
    .join(';')).filter(Boolean);
}

subscribe('http.server.request.start', ({request, response}) => {
  if (request.socket.localAddress !== '127.0.0.1' || request.socket.localPort !== 8878 ||
      request.headers.host !== '127.0.0.1:8878') return;
  const original = response.setHeader;
  response.setHeader = function(name, value) {
    if (name.toLowerCase() === 'content-security-policy') {
      const policies = localPolicy(value);
      if (!policies.length) return this;
      value = policies;
    }
    return original.call(this, name, value);
  };
});
