import { RESOLUTION_PRESETS } from '../constants/presets.js';
import { HistoryManager } from '../core/history.js';
import { snapshotWallpaper } from '../core/state.js';
import { validateDimensions, MAX_SEED } from '../core/validation.js';
import { createShareURL, wallpaperFromHash, browserStorage, saveSession } from '../core/session.js';
import { applyMaterialTheme } from '../core/monet.js';
import { rgbToHsl, hslToHex, hexToRgb } from '../core/color.js';
import { showToast } from './toast.js';
import { setupExportControls } from './exports.js';
import { setupPanelControls } from './panel.js';
import { setupColorControls } from './colors.js';
import { setupKeyboardShortcuts } from './shortcuts.js';

export function setupControls(state, onStateChange, mockupManager) {
  const history = new HistoryManager(25);
  history.push(state);
  const exportControls = setupExportControls(state);
  const { downloadPNG, copyClipboard } = exportControls;

  // 1. 初始化并联动 Jetpack Compose 动态主题 (DynamicColorScheme)
  function syncTheme() {
    applyMaterialTheme(state.color1, state.isDark);
  }
  syncTheme();

  // 2. 艺术形态模式切换 (Compose SegmentedButton)
  const modeTabs = document.querySelectorAll('.m3-segmented-btn');
  modeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      modeTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.artMode = tab.dataset.mode;
      syncModeSelection();
      commitStateChange();
      const label = tab.querySelector('span:not(.material-symbols-rounded)')?.textContent.trim() || tab.textContent.trim();
      const icon = tab.querySelector('.material-symbols-rounded')?.textContent.trim() || 'category';
      showToast(`艺术形态：${label}`, 1200, icon);
    });
  });

  const colorControls = setupColorControls(state, {
    onChange: pushHistory => { syncTheme(); commitStateChange(false, pushHistory); }
  });

  function invertHex(hex) {
    const { r, g, b } = hexToRgb(hex);
    const { h, s, l } = rgbToHsl(r, g, b);
    const newL = Math.max(8, Math.min(92, 100 - l));
    return hslToHex(h, s, newL);
  }

  function invertWallpaperColors() {
    state.color1 = invertHex(state.color1);
    state.color2 = invertHex(state.color2);
    syncTheme();
    commitStateChange();
    showToast('已反转壁纸明暗色调', 1200, 'invert_colors');
  }

  const invertColorsBtn = document.getElementById('invertColorsBtn');
  if (invertColorsBtn) {
    invertColorsBtn.addEventListener('click', invertWallpaperColors);
  }

  // 深浅主题切换 (Material Symbols Rounded 图标切换)
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const themeIcon = document.getElementById('themeIcon');
  if (themeIcon) {
    themeIcon.textContent = state.isDark ? 'dark_mode' : 'light_mode';
  }
  themeToggleBtn.addEventListener('click', (e) => {
    state.isDark = !state.isDark;
    if (themeIcon) {
      themeIcon.textContent = state.isDark ? 'dark_mode' : 'light_mode';
    }
    if (e.shiftKey) {
      state.color1 = invertHex(state.color1);
      state.color2 = invertHex(state.color2);
      commitStateChange();
    }
    syncTheme();
    saveSession(state, browserStorage());
    showToast(state.isDark ? '已切换至深色模式' : '已切换至浅色模式', 1200, state.isDark ? 'dark_mode' : 'light_mode');
  });

  // 5. 滑块控制 (Compose Sliders)
  const bandSlider = document.getElementById('bandCountSlider');
  const angleSlider = document.getElementById('angleSlider');
  const curvSlider = document.getElementById('curvSlider');
  const freqSlider = document.getElementById('freqSlider');
  const grainSlider = document.getElementById('grainSlider');

  bandSlider.addEventListener('input', (e) => {
    state.bandCount = parseInt(e.target.value, 10);
    syncModeControls();
    commitStateChange(false, false);
  });
  bandSlider.addEventListener('change', () => commitStateChange());

  angleSlider.value = state.angle;
  document.getElementById('angleVal').textContent = `${state.angle}°`;
  angleSlider.addEventListener('input', (e) => {
    state.angle = parseInt(e.target.value, 10);
    document.getElementById('angleVal').textContent = `${state.angle}°`;
    commitStateChange(false, false);
  });
  angleSlider.addEventListener('change', () => commitStateChange());

  curvSlider.addEventListener('input', (e) => {
    state.curvature = parseInt(e.target.value, 10) / 100;
    document.getElementById('curvVal').textContent = `${e.target.value}%`;
    commitStateChange(false, false);
  });
  curvSlider.addEventListener('change', () => commitStateChange());

  const freqLabels = ['简约单峰 (1x)', '双重流线 (2x)', '自然水波 (3x)'];
  freqSlider.addEventListener('input', (e) => {
    state.harmonics = parseInt(e.target.value, 10);
    syncModeControls();
    commitStateChange(false, false);
  });
  freqSlider.addEventListener('change', () => commitStateChange());

  grainSlider.addEventListener('input', (e) => {
    state.grain = parseInt(e.target.value, 10) / 100;
    document.getElementById('grainVal').textContent = `${e.target.value}%`;
    commitStateChange(false, false);
  });
  grainSlider.addEventListener('change', () => commitStateChange());

  document.getElementById('shadowToggle').addEventListener('change', (e) => {
    state.hasShadow = e.target.checked;
    commitStateChange();
  });

  document.getElementById('gradientToggle').addEventListener('change', (e) => {
    state.useGradient = e.target.checked;
    commitStateChange();
  });

  // 6. 分辨率预设渲染 (Compose Tonal Cards)
  const resGrid = document.getElementById('resGrid');
  function refreshResGrid() {
    resGrid.innerHTML = '';
    RESOLUTION_PRESETS.forEach((res) => {
      const btn = document.createElement('button');
      const isThisActive = (state.targetW === res.w && state.targetH === res.h);
      btn.className = `m3-res-card ${isThisActive ? 'active' : ''}`;
      btn.setAttribute('aria-pressed', String(isThisActive));
      btn.dataset.w = res.w;
      btn.dataset.h = res.h;
      btn.innerHTML = `
        <div class="name">${res.name} <span class="badge">${res.badge}</span></div>
        <div class="dim">${res.w} × ${res.h}</div>
      `;
      btn.addEventListener('click', () => {
        document.querySelectorAll('.m3-res-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.targetW = res.w;
        state.targetH = res.h;
        syncResolutionSelection();
        updateMobileRatioLabel();
        commitStateChange(true);
      });
      resGrid.appendChild(btn);
    });
  }
  refreshResGrid();

  const outputWidthInput = document.getElementById('outputWidthInput');
  const outputHeightInput = document.getElementById('outputHeightInput');
  function syncOutputFields() {
    outputWidthInput.value = state.targetW;
    outputHeightInput.value = state.targetH;
    document.getElementById('outputSizeHint').textContent = `${state.targetW} × ${state.targetH} · ${(state.targetW * state.targetH / 1000000).toFixed(1)} MP`;
  }
  function applyOutputDimensions() {
    const width = Number(outputWidthInput.value), height = Number(outputHeightInput.value);
    try {
      validateDimensions(width, height);
      state.targetW = width; state.targetH = height;
      refreshResGrid(); updateMobileRatioLabel();
      commitStateChange(true);
    } catch (error) { showToast(error.message, 3500, 'error'); }
  }
  document.getElementById('customResolutionForm').addEventListener('submit', e => {
    e.preventDefault(); applyOutputDimensions();
  });
  document.getElementById('swapDimensionsBtn').addEventListener('click', () => {
    const width = outputWidthInput.value;
    outputWidthInput.value = outputHeightInput.value;
    outputHeightInput.value = width;
    applyOutputDimensions();
  });
  document.getElementById('seedForm').addEventListener('submit', e => {
    e.preventDefault();
    const seed = Number(document.getElementById('seedInput').value);
    if (!Number.isInteger(seed) || seed < 0 || seed > MAX_SEED) {
      showToast(`种子必须为 0 至 ${MAX_SEED} 的整数`, 2500, 'error'); return;
    }
    state.seed = seed;
    commitStateChange();
  });

  // 移动端快速比例切换 (手机竖屏 9:20 与 电脑横屏 3:2 互切)
  const mobileRatioBtn = document.getElementById('mobileRatioBtn');
  const mobileRatioLabel = document.getElementById('mobileRatioLabel');

  function updateMobileRatioLabel() {
    if (!mobileRatioLabel) return;
    const isPortrait = state.targetH > state.targetW;
    mobileRatioLabel.textContent = isPortrait ? '竖屏' : '横屏';
  }
  updateMobileRatioLabel();

  if (mobileRatioBtn) {
    mobileRatioBtn.addEventListener('click', () => {
      const prevW = state.targetW;
      const prevH = state.targetH;
      if (prevW === prevH) {
        state.targetW = 1080;
        state.targetH = 2400;
      } else {
        state.targetW = prevH;
        state.targetH = prevW;
      }
      const isPortrait = state.targetH > state.targetW;
      state.angle = isPortrait ? -55 : -35;
      angleSlider.value = state.angle;
      document.getElementById('angleVal').textContent = `${state.angle}°`;
      updateMobileRatioLabel();
      refreshResGrid();
      commitStateChange(true);
      showToast(isPortrait ? '已切换为竖屏比例' : '已切换为横屏比例', 1200, isPortrait ? 'smartphone' : 'laptop');
    });
  }

  // 7. 随机造型生成
  function randomize() {
    state.seed = Math.floor(Math.random() * 1000000);
    document.getElementById('seedInput').value = state.seed;
    const isPortrait = state.targetH > state.targetW;
    const baseAngle = isPortrait ? -55 : -35;
    state.angle = baseAngle + Math.floor(Math.random() * 16 - 8);
    angleSlider.value = state.angle;
    document.getElementById('angleVal').textContent = `${state.angle}°`;
    commitStateChange();
    showToast('已生成全新造型', 1000, 'casino');
  }

  document.getElementById('randomBtn').addEventListener('click', randomize);
  document.getElementById('quickRandomBtn').addEventListener('click', randomize);

  // 8. 撤销 / 重做
  const undoBtn = document.getElementById('undoBtn');
  const redoBtn = document.getElementById('redoBtn');

  function updateUndoRedoUI() {
    if (undoBtn) undoBtn.disabled = !history.canUndo();
    if (redoBtn) redoBtn.disabled = !history.canRedo();
  }

  function applySnapshot(snap) {
    colorControls.cancelExtraction(true);
    Object.assign(state, snap);

    syncModeSelection();
    bandSlider.value = state.bandCount;
    angleSlider.value = state.angle;
    document.getElementById('angleVal').textContent = `${state.angle}°`;
    curvSlider.value = Math.round(state.curvature * 100);
    document.getElementById('curvVal').textContent = `${curvSlider.value}%`;
    freqSlider.value = state.harmonics;
    grainSlider.value = Math.round(state.grain * 100);
    document.getElementById('grainVal').textContent = `${grainSlider.value}%`;
    document.getElementById('shadowToggle').checked = state.hasShadow;
    document.getElementById('gradientToggle').checked = state.useGradient;

    syncModeControls();
    updateMobileRatioLabel();
    refreshResGrid();
    syncOutputFields();
    document.getElementById('seedInput').value = state.seed;
    colorControls.sync();
    syncTheme();
    onStateChange(true);
    updateUndoRedoUI();
  }

  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      const snap = history.undo();
      if (snap) {
        applySnapshot(snap);
        showToast('已撤销', 1000, 'undo');
      }
    });
  }

  if (redoBtn) {
    redoBtn.addEventListener('click', () => {
      const snap = history.redo();
      if (snap) {
        applySnapshot(snap);
        showToast('已重做', 1000, 'redo');
      }
    });
  }

  function syncModeControls() {
    const mode = state.artMode;
    const labels = { waves: '条带数量', pebbles: '圆石数量', topography: '等高线层数',
      arcs: '光环层数', bloom: '花瓣层数', hills: '山峦层数' };
    const extra = { waves: 0, pebbles: 1, topography: 2, arcs: 1, bloom: 1, hills: 1 };
    const freqText = {
      waves: freqLabels,
      topography: ['三重起伏', '四重起伏', '五重起伏'],
      bloom: ['六瓣', '八瓣', '十二瓣'],
      hills: ['平缓', '起伏', '嶙峋']
    };
    const freqTitles = {
      waves: '起伏频次', topography: '起伏频次',
      bloom: '花瓣瓣数', hills: '地貌起伏'
    };
    const curvTitles = {
      waves: '流线曲率', pebbles: '鹅卵石曲度', topography: '等高线起伏',
      arcs: '光环扩散比例', bloom: '花瓣饱满度', hills: '山脊险峻度'
    };
    document.getElementById('bandCountLabel').textContent = labels[mode];
    document.getElementById('bandCountVal').textContent = state.bandCount + extra[mode];
    const curvLabel = document.getElementById('curvLabel');
    if (curvLabel) curvLabel.textContent = curvTitles[mode] || '形状起伏';
    const freqLabel = document.getElementById('freqLabel');
    if (freqLabel) freqLabel.textContent = freqTitles[mode] || '起伏频次';
    document.getElementById('freqControl').hidden = !freqText[mode];
    if (freqText[mode]) {
      const idx = Math.max(0, Math.min(2, (state.harmonics || 1) - 1));
      document.getElementById('freqVal').textContent = freqText[mode][idx];
    }
    document.getElementById('angleLabel').textContent = mode === 'waves' ? '流线倾斜角度' : '渐变方向';
    angleSlider.disabled = mode !== 'waves' && !state.useGradient;
    angleSlider.closest('.m3-slider-item').classList.toggle('control-disabled', angleSlider.disabled);
  }

  function syncModeSelection() {
    modeTabs.forEach(tab => {
      const active = tab.dataset.mode === state.artMode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
    });
  }

  function syncResolutionSelection() {
    resGrid.querySelectorAll('.m3-res-card').forEach(btn => {
      const active = Number(btn.dataset.w) === state.targetW && Number(btn.dataset.h) === state.targetH;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function commitStateChange(needsLayoutResize = false, pushHistory = true) {
    colorControls.sync();
    syncModeControls();
    if (needsLayoutResize) syncOutputFields();
    if (pushHistory) {
      history.push(state);
      updateUndoRedoUI();
    }
    onStateChange(needsLayoutResize);
  }

  const { toggleSheet } = setupPanelControls({
    onStateChange, onModalChange: exportControls.setModalContainer
  });
  document.getElementById('mobileRandomBtn').addEventListener('click', randomize);
  document.getElementById('mobilePaletteBtn').addEventListener('click', colorControls.randomize);

  // 11. 桌面挂件透视 (Mockup) 状态联动
  const mockupBtn = document.getElementById('toggleMockupBtn');
  const panelMockupBtn = document.getElementById('panelMockupBtn');

  function toggleMockup() {
    const isActive = mockupManager.toggle();
    [mockupBtn, panelMockupBtn].filter(Boolean).forEach(btn => {
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
    showToast(isActive ? '已开启桌面预览' : '已关闭桌面预览', 1000, 'devices');
  }

  [mockupBtn, panelMockupBtn].filter(Boolean).forEach(btn => btn.setAttribute('aria-pressed', 'false'));
  if (mockupBtn) mockupBtn.addEventListener('click', toggleMockup);
  if (panelMockupBtn) panelMockupBtn.addEventListener('click', toggleMockup);

  function copyLinuxConfig() {
    const filename = `material_you_${state.artMode}_${state.targetW}x${state.targetH}_${state.seed}.png`;
    const config = `# === Hyprland (swww) 壁纸配置 ===
# 1. 在 ~/.config/hypr/hyprland.conf 中启动守护进程：
exec-once = swww-daemon

# 2. 切换壁纸命令：
swww img ~/Pictures/${filename} --transition-type wipe --transition-angle 30 --transition-step 90

# === hyprpaper 替代方案 (~/.config/hypr/hyprpaper.conf) ===
# preload = ~/Pictures/${filename}
# wallpaper = ,~/Pictures/${filename}
`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(config)
        .then(() => showToast('已复制 Hyprland / swww 壁纸配置！', 2000, 'terminal'))
        .catch(() => showToast('无法写入剪贴板，请手动复制', 2500, 'error'));
    } else {
      showToast('当前浏览器不支持直接写入剪贴板', 2500, 'error');
    }
  }
  document.getElementById('copyLinuxConfigBtn')?.addEventListener('click', copyLinuxConfig);

  setupKeyboardShortcuts({
    undo: () => undoBtn?.click(), redo: () => redoBtn?.click(),
    downloadPNG, copyClipboard, randomize, togglePanel: toggleSheet, toggleMockup,
    invertColors: invertWallpaperColors
  });

  colorControls.sync();
  // Restore every control from the same artwork state used by the renderer.
  applySnapshot(snapshotWallpaper(state));

  document.getElementById('shareBtn').addEventListener('click', async () => {
    const url = createShareURL(state, location.href);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(url);
      showToast('作品链接已复制，可直接分享', 2200, 'link');
    } catch {
      const dialog = document.getElementById('shareDialog');
      const input = document.getElementById('shareUrlInput');
      input.value = url;
      dialog.showModal();
      input.focus(); input.select();
    }
  });
  document.getElementById('closeShareDialogBtn').addEventListener('click', () => document.getElementById('shareDialog').close());

  window.addEventListener('hashchange', () => {
    try {
      const snapshot = wallpaperFromHash(location.hash);
      if (!snapshot) return;
      history.push(snapshot);
      applySnapshot(snapshot);
      showToast('已载入分享作品', 2000, 'link');
    } catch (error) { showToast(error.message, 3500, 'error'); }
  });
}
