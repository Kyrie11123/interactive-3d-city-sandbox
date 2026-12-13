const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const dir = __dirname;
const project = path.resolve(dir, '../..');
const models = path.join(dir, 'landmarks');
const photos = path.join(project, 'references', 'guangzhou');

const expectedIds = [
  'canton_tower',
  'east_tower',
  'west_tower',
  'opera_house',
  'guangdong_museum',
  'gz_library',
  'haixinsha',
  'liede_bridge',
  'haixin_bridge',
  'tianhe_stadium',
  'pazhou_fair',
  'chigang_pagoda',
];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

module.exports = function packGuangzhou(embed, safeJson) {
  const sites = readJson(path.join(models, 'manifest.json'));
  if (sites.length !== expectedIds.length || expectedIds.some((id) => !sites.some((s) => s.id === id))) {
    throw new Error('广州十二座地标索引不完整或存在缺失');
  }

  const embedJpg = (tag, file) => {
    const buf = fs.readFileSync(file);
    if (buf.length < 2 || buf.readUInt16BE(0) !== 0xffd8) {
      throw new Error('广州 JPEG 资源格式异常 ' + file);
    }
    embed(tag, buf.toString('base64'));
  };

  const embedPng = (tag, file) => {
    const buf = fs.readFileSync(file);
    if (buf.length < 4 || buf.readUInt32BE(0) !== 0x89504e47) {
      throw new Error('广州 PNG 资源格式异常 ' + file);
    }
    embed(tag, buf.toString('base64'));
  };

  embed(
    'gz-city-data',
    zlib.gzipSync(fs.readFileSync(path.join(dir, 'gz-city-data.json')), { level: 7 }).toString('base64')
  );
  embedJpg('gz-ortho', path.join(dir, 'gz-ortho.jpg'));
  embedPng('gz-relief', path.join(dir, 'gz-relief.png'));

  for (const s of sites) {
    const photoDir = path.join(photos, s.id);
    s.photo = readJson(path.join(photoDir, 'photo.json'));

    const glbPath = path.join(models, s.glb || s.id + '.glb');
    const glb = fs.readFileSync(glbPath);
    if (glb.length < 12 || glb.toString('ascii', 0, 4) !== 'glTF' || glb.readUInt32LE(8) !== glb.length) {
      throw new Error('广州地标 GLB 格式无效 ' + s.id);
    }
    if (![s.cx, s.cz, s.height].every(Number.isFinite)) {
      throw new Error('广州地标坐标或高度无效 ' + s.id);
    }
    embed('gz-model-' + s.id, zlib.gzipSync(glb, { level: 8 }).toString('base64'));

    embedJpg('gz-photo-' + s.id, path.join(photoDir, 'photo.jpg'));
    embedJpg('gz-elevations-' + s.id, path.join(photoDir, 'elevations.jpg'));
    embedJpg('gz-thumb-' + s.id, path.join(models, s.id + '-thumb.jpg'));
    embedJpg('gz-views-' + s.id, path.join(models, s.id + '-views.jpg'));
    embedJpg('gz-materials-' + s.id, path.join(models, s.id + '-materials.jpg'));
  }

  return '<script type="application/json" id="gz-manifest">' + safeJson(sites) + '</script>\n';
};
