import * as T from 'three';

// 3-City Atmospheric & Optical Rendering Suite:
// 1. Physically-based PMREM Day & Night Environment Reflection Maps (so glass & metal reflect real sky/horizon!)
// 2. Realistic Atmospheric Scattering Sky Dome (day golden sun disc + deep midnight horizon city glow & moon)
// 3. 5-Pass Additive Optical Scatter Bloom ("cityLightHalo" from hangzhou/optics.js)

export function createDayEnvironment(renderer) {
  const width = 512, height = 256;
  const data = new Float32Array(width * height * 4);
  const zenith = [0.22, 0.48, 0.90];
  const horizon = [1.18, 1.28, 1.36];
  const ground = [0.22, 0.25, 0.22];
  for (let x = 0; x < width; x++) {
    const az = ((x + 0.5) / width) * Math.PI * 2 - Math.PI;
    const tower = Math.floor((x + 11) / 11);
    const lower = 0.035 + 0.11 * (0.5 + 0.5 * Math.sin(tower * 53 + Math.cos(tower * 7)));
    const distant = 0.045 + 0.04 * (Math.sin(3 * az) + 0.38 * Math.sin(9 * az + 1.4));
    const sunAz = Math.max(0, Math.cos(az - 0.72));
    for (let y = 0; y < height; y++) {
      const elev = Math.sin(((y + 0.5) / height - 0.5) * Math.PI);
      const air = Math.pow(Math.max(0, elev), 0.55);
      const rim = Math.exp(-Math.pow((elev - 0.14) * 3.5, 2));
      const haze = 0.22 * rim * sunAz;
      for (let c = 0; c < 3; c++) {
        let v = horizon[c] + (zenith[c] - horizon[c]) * air + haze;
        if (elev < distant) v = [0.36, 0.46, 0.50][c] + 0.04 * Math.cos(az * 6.0);
        if (elev < lower * (1 - sunAz * 0.65)) {
          const face = 0.62 + 0.24 * Math.cos(az * 2.1) + 0.09 * Math.sin(tower * 8);
          v = [0.54, 0.60, 0.64][c] * face;
        }
        if (elev < -0.055) v = ground[c] * (1 + 0.15 * Math.cos(az * 3.0));
        data[4 * (y * width + x) + c] = Math.max(0.02, v);
      }
      data[4 * (y * width + x) + 3] = 1;
    }
  }
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  const pmrem = new T.PMREMGenerator(renderer);
  const res = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return res;
}

export function createNightEnvironment(renderer) {
  const width = 256, height = 128;
  const data = new Float32Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    const az = ((x + 0.5) / width) * Math.PI * 2 - Math.PI;
    const cityBand = 0.5 + 0.5 * Math.sin(az * 3.0 + 0.8);
    for (let y = 0; y < height; y++) {
      const elev = Math.sin(((y + 0.5) / height - 0.5) * Math.PI);
      const h = Math.max(0, elev);
      const glow = Math.exp(-Math.abs(elev) * 6.5);
      // Cool cyan/blue Pearl River + warm golden skyline reflection band near horizon!
      const r = 0.02 + 0.24 * glow * (0.4 + 0.6 * cityBand) + 0.02 * (1 - h);
      const g = 0.05 + 0.28 * glow + 0.04 * (1 - h);
      const b = 0.12 + 0.36 * glow * (1.1 - 0.3 * cityBand) + 0.08 * (1 - h);
      const k = 4 * (y * width + x);
      data[k] = r; data[k + 1] = g; data[k + 2] = b; data[k + 3] = 1;
    }
  }
  const tex = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  const pmrem = new T.PMREMGenerator(renderer);
  const res = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return res;
}

export function createGuangzhouSky(scene, uniforms) {
  const material = new T.ShaderMaterial({
    uniforms: { skyNight: uniforms.night },
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: `
      varying vec3 skyDir;
      void main() {
        skyDir = position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform float skyNight;
      varying vec3 skyDir;
      void main() {
        vec3 dir = normalize(skyDir);
        vec3 sunDir = normalize(vec3(0.46, 0.56, 0.42));
        float h = clamp(dir.y, 0.0, 1.0);
        float towards = max(0.0, dot(dir, sunDir));
        // Crisp warm-clear Lingnan daylight sky
        vec3 dayH = vec3(0.68, 0.80, 0.86);
        vec3 dayZ = vec3(0.15, 0.38, 0.62);
        vec3 dayCol = mix(dayH, dayZ, pow(h, 0.54));
        dayCol += vec3(0.24, 0.19, 0.11) * pow(towards, 14.0);
        dayCol += vec3(1.65, 1.18, 0.65) * smoothstep(0.99996, 0.999995, towards);

        // Deep photographic midnight sky with Pearl River urban horizon haze & moon
        float inland = pow(max(0.0, dot(normalize(vec3(-0.25, 0.02, -0.96)), dir)), 2.0);
        vec3 nightH = mix(vec3(0.036, 0.058, 0.104), vec3(0.095, 0.074, 0.102), inland);
        float haze = exp(-h * (8.0 - 2.2 * inland));
        vec3 nightCol = mix(vec3(0.005, 0.011, 0.032), nightH, haze);
        vec3 moonDir = normalize(vec3(-0.42, 0.36, -0.82));
        float moon = max(0.0, dot(dir, moonDir));
        nightCol += vec3(0.042, 0.068, 0.10) * pow(moon, 120.0)
                  + vec3(1.45, 1.62, 1.78) * smoothstep(0.99996, 0.999988, moon);

        gl_FragColor = vec4(mix(dayCol, nightCol, skyNight), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new T.Mesh(new T.SphereGeometry(1, 32, 16), material);
  sky.name = '大气散射天空穹顶';
  sky.renderOrder = -10000;
  sky.frustumCulled = false;
  scene.add(sky);
  return {
    update(camera) {
      sky.position.copy(camera.position);
      sky.scale.setScalar(camera.far * 0.45);
    },
    dispose() { sky.geometry.dispose(); material.dispose(); },
  };
}

// Exact 5-pass downsampled optical scatter bloom ("cityLightHalo" from hangzhou/optics.js)
export function createCityLightHalo(renderer) {
  const tri = new T.BufferGeometry();
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const source = { value: null };
  const offset = { value: new T.Vector2() };
  const size = new T.Vector2();
  const vs = 'varying vec2 uv0; void main(){ uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position, 1.0); }';

  function makeMat(body, additive = false) {
    return new T.ShaderMaterial({
      uniforms: { src: source, delta: offset },
      vertexShader: vs,
      fragmentShader: 'uniform sampler2D src; uniform vec2 delta; varying vec2 uv0;' + body,
      depthTest: false,
      depthWrite: false,
      transparent: additive,
      blending: additive ? T.AdditiveBlending : T.NoBlending,
      toneMapped: false,
    });
  }

  const extract = makeMat(`
    vec3 emitAt(vec2 uv) {
      vec3 c = texture2D(src, uv).rgb;
      float hi = smoothstep(0.56, 0.92, max(c.r, max(c.g, c.b)));
      float lu = smoothstep(0.26, 0.72, dot(c, vec3(0.22, 0.64, 0.14)));
      return c * hi * lu;
    }
    void main() {
      vec2 d = delta * 0.31;
      gl_FragColor = vec4(0.25 * (emitAt(uv0 + d) + emitAt(uv0 - d) + emitAt(uv0 + vec2(-d.x, d.y)) + emitAt(uv0 + vec2(d.x, -d.y))), 1.0);
    }
  `);

  const blurBody = `
    vec3 scatter() {
      return 0.25 * texture2D(src, uv0).rgb
           + 0.235 * (texture2D(src, uv0 + delta * 1.25).rgb + texture2D(src, uv0 - delta * 1.25).rgb)
           + 0.105 * (texture2D(src, uv0 + delta * 3.17).rgb + texture2D(src, uv0 - delta * 3.17).rgb)
           + 0.035 * (texture2D(src, uv0 + delta * 5.65).rgb + texture2D(src, uv0 - delta * 5.65).rgb);
    }
  `;
  const across = makeMat(blurBody + 'void main(){ gl_FragColor = vec4(scatter(), 1.0); }');
  const composite = makeMat(blurBody + 'void main(){ gl_FragColor = vec4(scatter() * 0.44, 1.0); }', true);

  const postScene = new T.Scene();
  const postCam = new T.Camera();
  const quad = new T.Mesh(tri, extract);
  quad.frustumCulled = false;
  postScene.add(quad);

  let frame = null, bright = null, soft = null;
  function draw(mat, tex, dest, dx, dy) {
    quad.material = mat;
    source.value = tex;
    offset.value.set(dx, dy);
    renderer.setRenderTarget(dest);
    renderer.render(postScene, postCam);
  }

  function render() {
    renderer.getDrawingBufferSize(size);
    const w = size.x, h = size.y;
    const sw = Math.max(1, Math.ceil(w / 5));
    const sh = Math.max(1, Math.ceil(h / 5));
    if (!frame || frame.image.width !== w || frame.image.height !== h) {
      frame?.dispose();
      frame = new T.FramebufferTexture(w, h);
      frame.minFilter = frame.magFilter = T.LinearFilter;
      if (bright) {
        bright.setSize(sw, sh);
        soft.setSize(sw, sh);
      } else {
        bright = new T.WebGLRenderTarget(sw, sh, { depthBuffer: false, stencilBuffer: false });
        soft = bright.clone();
      }
    }
    renderer.copyFramebufferToTexture(frame);
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      draw(extract, frame, bright, 1 / sw, 1 / sh);
      draw(across, bright.texture, soft, 1 / sw, 0);
      draw(composite, soft.texture, null, 0, 1 / sh);
    } finally {
      renderer.autoClear = auto;
      renderer.setRenderTarget(null);
    }
  }

  return {
    render,
    dispose() {
      frame?.dispose(); bright?.dispose(); soft?.dispose();
      extract.dispose(); across.dispose(); composite.dispose();
      tri.dispose();
    },
  };
}
