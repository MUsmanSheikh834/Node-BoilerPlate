// Manifest `transports` field (validation) and collecting handlers from the module list (fixture modules).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { normalizeManifest, ModuleManifestError } = require('../../../core/modules/manifest');
const { resetModules, getModules, getTransportHandlers } = require('../../../core/modules/modules');

describe('manifest transports field', () => {
  let root;
  let tmp; // the module folder: its name must be the manifest name
  const write = (rel, body = '') => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), body);
  };
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'transports-')); tmp = path.join(root, 'widgets'); fs.mkdirSync(tmp); });
  afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); resetModules(); });

  const norm = (transports) => normalizeManifest({ name: 'widgets', transports }, tmp);

  it('is optional: no transports gives null paths', () => {
    expect(norm(undefined).transports).toEqual({ grpc: null, socket: null, mqtt: null });
  });

  it('resolves each declared file to an absolute path', () => {
    write('grpc.js');
    write('mqtt.js');
    expect(norm({ grpc: './grpc.js', mqtt: './mqtt.js' }).transports).toEqual({
      grpc: path.join(tmp, 'grpc.js'), socket: null, mqtt: path.join(tmp, 'mqtt.js')
    });
  });

  it('fails when a declared file does not exist', () => {
    expect(() => norm({ socket: './socket.js' })).toThrow(/transports\.socket file \.\/socket\.js does not exist/);
    expect(() => norm({ socket: './socket.js' })).toThrow(ModuleManifestError);
  });

  it('fails on an unknown transport, a non-string path and a non-object value', () => {
    expect(() => norm({ amqp: './x.js' })).toThrow(/transports\.amqp is not a known transport/);
    expect(() => norm({ grpc: 1 })).toThrow(/transports\.grpc must be a file path/);
    expect(() => norm('./grpc.js')).toThrow(/transports must be an object/);
    expect(() => norm(['./grpc.js'])).toThrow(/transports must be an object/);
  });
});

describe('getTransportHandlers (fixture modules)', () => {
  let tmp;
  const write = (rel, body = '') => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), body);
  };
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'transports-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); resetModules(); });

  const setup = () => {
    write('registry.js', "module.exports = ['b', 'a', 'c'];");
    write('a/module.js', "module.exports = { name: 'a', transports: { grpc: './grpc.js', socket: './socket.js' } };");
    write('a/grpc.js', "module.exports = () => 'a-grpc';");
    write('a/socket.js', "module.exports = () => 'a-socket';");
    write('b/module.js', "module.exports = { name: 'b', transports: { grpc: './grpc.js' } };");
    write('b/grpc.js', "module.exports = () => 'b-grpc';");
    write('c/module.js', "module.exports = { name: 'c' };");
    resetModules(tmp);
  };

  it('returns the factories of the modules that declare the transport, in module order', () => {
    setup();
    expect(getTransportHandlers('grpc').map((h) => [h.module, h.factory()])).toEqual([['b', 'b-grpc'], ['a', 'a-grpc']]);
    expect(getTransportHandlers('socket').map((h) => [h.module, h.factory()])).toEqual([['a', 'a-socket']]);
    expect(getTransportHandlers('mqtt')).toEqual([]);
  });

  it('rejects a transport file that does not export a factory function', () => {
    setup();
    write('a/grpc.js', 'module.exports = { not: "a function" };');
    expect(() => getTransportHandlers('grpc')).toThrow(/modules\/a: transports\.grpc must export a factory function/);
  });

  it('fails at module resolution when a declared file is missing', () => {
    write('registry.js', "module.exports = ['a'];");
    write('a/module.js', "module.exports = { name: 'a', transports: { mqtt: './mqtt.js' } };");
    resetModules(tmp);
    expect(() => getModules()).toThrow(/transports\.mqtt file \.\/mqtt\.js does not exist/);
  });
});

describe('real modules declare their transports', () => {
  it('lists which modules own which transport files', () => {
    resetModules();
    const owners = (kind) => getModules().filter((m) => m.transports[kind]).map((m) => m.name).sort();
    expect(owners('grpc')).toEqual(['auth', 'orders', 'users']);
    expect(owners('socket')).toEqual(['auth', 'notifications', 'orders', 'users']);
    expect(owners('mqtt')).toEqual(['notifications', 'orders']);
  });
});
