import type Artplayer from 'artplayer';
import { createUpscaler } from './anime4k';
import { useAppStore, type AppSettings } from './store';

/** Keep the original video as the playback/controls/PiP source. Only overlay a
 * canvas once we actually have an enhanced frame to present. */
export function attachSuperResolution(art: Artplayer, notify: (message: string) => void) {
  const video = art.video;
  const select = document.createElement('select');
  select.title = '超分辨率（Anime4K 2×）';
  select.setAttribute('aria-label', select.title);
  select.add(new Option('超分：关', 'off'));
  select.add(new Option('超分：效率', 'efficiency'));
  select.add(new Option('超分：质量', 'quality'));
  // Keep the native picker's arrow/space keys out of the playback shortcuts.
  select.addEventListener('keydown', (event) => event.stopPropagation());
  select.addEventListener('change', () => {
    const mode = select.value;
    if (mode === 'off' || mode === 'efficiency' || mode === 'quality') {
      useAppStore.getState().updateSettings({ superResolution: mode });
    }
  });
  art.controls.add({ name: 'super-resolution', position: 'right', index: 0, html: select });
  let stop: (() => void) | undefined;
  function apply(mode: AppSettings['superResolution']) {
    select.value = mode;
    stop?.();
    stop = undefined;
    if (mode !== 'efficiency' && mode !== 'quality') return;

    const controller = new AbortController();
    const { signal } = controller;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    let renderer: ReturnType<typeof createUpscaler> | undefined;
    let frame: number | undefined;
    const hide = () => { canvas.hidden = true; };
    const syncStyle = () => {
      canvas.style.cssText = video.style.cssText;
      Object.assign(canvas.style, {
        position: 'absolute', inset: '0', zIndex: '10', pointerEvents: 'none',
        width: video.style.width || '100%', height: video.style.height || '100%',
        objectFit: getComputedStyle(video).objectFit,
      });
    };
    const observer = new MutationObserver(syncStyle);
    stop = () => {
      controller.abort();
      observer.disconnect();
      if (frame !== undefined) video.cancelVideoFrameCallback(frame);
      renderer?.dispose();
      canvas.remove();
    };
    function fail() {
      if (signal.aborted) return;
      stop?.();
      stop = undefined;
      notify('当前设备或视频源无法使用超分辨率，已恢复原画');
    }
    function draw() {
      if (!renderer || signal.aborted || video.seeking || video.readyState < 2 || !video.videoWidth) return;
      try {
        renderer.draw(video);
        canvas.hidden = false;
      } catch {
        fail();
      }
    }
    function nextFrame() {
      draw();
      if (!signal.aborted) frame = video.requestVideoFrameCallback(nextFrame);
    }
    async function start() {
      const size = mode === 'efficiency' ? 'S' : 'M';
      const response = await fetch(`/shaders/Anime4K_Upscale_CNN_x2_${size}.glsl`, { signal });
      if (!response.ok) throw new Error('着色器加载失败');
      const shader = await response.text();
      if (signal.aborted) return;
      renderer = createUpscaler(canvas, shader);
      canvas.addEventListener('webglcontextlost', fail, { signal });
      hide();
      syncStyle();
      observer.observe(video, { attributes: true, attributeFilter: ['style', 'class'] });
      video.after(canvas);
      for (const event of ['emptied', 'loadstart', 'seeking', 'error']) {
        video.addEventListener(event, hide, { signal });
      }
      video.addEventListener('seeked', draw, { signal });
      nextFrame();
    }
    void start().catch(fail);
  }
  apply(useAppStore.getState().superResolution);
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (state.superResolution !== previous.superResolution) apply(state.superResolution);
  });
  return () => { unsubscribe(); stop?.(); };
}
