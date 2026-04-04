import { config } from './config.js';

export class DebugPanel {
    constructor(mapGenerator) {
        this.mapGenerator = mapGenerator;
        this.visible = false;
        this._playerPos = { x: 0, z: 0 };
        this.onOpen = null;
        this.onClose = null;
        this._build();
        document.addEventListener('keydown', e => { if (e.code === 'Backquote') this.toggle(); });
    }

    _build() {
        const style = document.createElement('style');
        style.textContent = `
            #debug-panel {
                position: fixed; top: 16px; right: 16px; width: 300px;
                background: rgba(3, 7, 3, 0.95);
                border: 1px solid #1e321e;
                color: #7a9a7a; font-family: monospace; font-size: 12px;
                padding: 0; z-index: 999; display: none;
                box-shadow: 0 4px 24px rgba(0,0,0,0.7);
            }
            #debug-panel .dbg-header {
                display: flex; justify-content: space-between; align-items: center;
                padding: 8px 12px; border-bottom: 1px solid #1a2a1a;
                color: #3a6a3a; font-size: 11px; letter-spacing: 3px;
            }
            #debug-panel .dbg-header span { color: #2a3a2a; letter-spacing: 0; font-size: 10px; }
            #debug-panel .dbg-stats {
                padding: 8px 12px; border-bottom: 1px solid #111e11;
                display: grid; grid-template-columns: 1fr 1fr;
                gap: 2px 12px; font-size: 11px;
            }
            .dbg-stat-label { color: #3a5a3a; }
            .dbg-stat-val   { color: #8aba8a; text-align: right; }
            .dbg-stat-full  { grid-column: 1 / -1; color: #3a5a3a; }
            .dbg-stat-full span { color: #8aba8a; float: right; }

            #debug-panel .dbg-section {
                padding: 10px 12px; border-bottom: 1px solid #111e11;
            }
            .dbg-control { margin-bottom: 10px; }
            .dbg-control:last-child { margin-bottom: 0; }
            .dbg-ctrl-header {
                display: flex; justify-content: space-between;
                margin-bottom: 4px;
            }
            .dbg-ctrl-header label { color: #557755; font-size: 11px; }
            .dbg-ctrl-header .dbg-num { color: #aaccaa; font-size: 12px; font-weight: bold; }
            .dbg-control input[type=range] {
                width: 100%; cursor: pointer; accent-color: #4a8a4a;
                height: 4px;
            }
            .dbg-lock-row {
                display: flex; align-items: center; gap: 8px; margin-bottom: 6px;
            }
            .dbg-lock-row label { color: #557755; font-size: 11px; flex: 1; }
            .dbg-lock-row input[type=checkbox] { cursor: pointer; accent-color: #4a8a4a; width: 14px; height: 14px; }
            .dbg-lock-row .dbg-num { color: #aaccaa; font-size: 12px; font-weight: bold; width: 36px; text-align: right; }

            #dbg-force-eels {
                width: 100%; padding: 9px 0; margin-top: 2px;
                background: #060e06; border: 1px solid #2a4a2a;
                color: #6aaa6a; font-family: monospace; font-size: 11px;
                letter-spacing: 2px; cursor: pointer; transition: all 0.15s;
            }
            #dbg-force-eels:hover {
                background: #0a160a; color: #aaeaaa; border-color: #4a7a4a;
            }
            #dbg-force-eels:active { background: #112211; }
        `;
        document.head.appendChild(style);

        const el = document.createElement('div');
        el.id = 'debug-panel';
        el.innerHTML = `
            <div class="dbg-header">
                DEBUG
                <span>[ \` ] to close</span>
            </div>

            <div class="dbg-stats">
                <span class="dbg-stat-label">pos x</span>
                <span class="dbg-stat-val" id="dbg-pos-x">—</span>
                <span class="dbg-stat-label">pos z</span>
                <span class="dbg-stat-val" id="dbg-pos-z">—</span>
                <span class="dbg-stat-full">corruption <span id="dbg-corruption">—</span></span>
                <span class="dbg-stat-label">eels</span>
                <span class="dbg-stat-val" id="dbg-eel-count">—</span>
                <span class="dbg-stat-label">anomalies</span>
                <span class="dbg-stat-val" id="dbg-anom-count">—</span>
            </div>

            <div class="dbg-section">
                <div class="dbg-lock-row">
                    <label for="dbg-corr-lock">lock corruption</label>
                    <input id="dbg-corr-lock" type="checkbox">
                    <span class="dbg-num" id="dbg-corr-num">0.90</span>
                </div>
                <input id="dbg-corr-slider" type="range" min="0" max="1" step="0.01" value="0.9"
                    style="width:100%;cursor:pointer;accent-color:#4a8a4a" disabled>
            </div>

            <div class="dbg-section">
                <div class="dbg-control">
                    <div class="dbg-ctrl-header">
                        <label>eel threshold</label>
                        <span class="dbg-num" id="dbg-eel-thresh-val">${config.eelThreshold.toFixed(2)}</span>
                    </div>
                    <input id="dbg-eel-thresh" type="range" min="0" max="1" step="0.01" value="${config.eelThreshold}">
                </div>
                <div class="dbg-control">
                    <div class="dbg-ctrl-header">
                        <label>eel spawn chance</label>
                        <span class="dbg-num" id="dbg-eel-chance-val">${config.eelChance.toFixed(2)}</span>
                    </div>
                    <input id="dbg-eel-chance" type="range" min="0" max="1" step="0.01" value="${config.eelChance}">
                </div>
                <div class="dbg-control">
                    <div class="dbg-ctrl-header">
                        <label>max eels</label>
                        <span class="dbg-num" id="dbg-eel-max-val">${config.eelMax}</span>
                    </div>
                    <input id="dbg-eel-max" type="range" min="1" max="40" step="1" value="${config.eelMax}">
                </div>
                <button id="dbg-force-eels">FORCE SPAWN EELS</button>
            </div>

            <div class="dbg-section">
                <div class="dbg-control">
                    <div class="dbg-ctrl-header">
                        <label>anomaly rate</label>
                        <span class="dbg-num" id="dbg-anomaly-val">${config.anomalyRate.toFixed(2)}</span>
                    </div>
                    <input id="dbg-anomaly" type="range" min="0" max="0.5" step="0.01" value="${config.anomalyRate}">
                </div>
            </div>
        `;

        el.addEventListener('mousedown', e => e.stopPropagation());
        el.addEventListener('click',     e => e.stopPropagation());
        document.body.appendChild(el);
        this.el = el;

        // Corruption lock
        const corrLock   = el.querySelector('#dbg-corr-lock');
        const corrSlider = el.querySelector('#dbg-corr-slider');
        const corrNum    = el.querySelector('#dbg-corr-num');
        corrLock.addEventListener('change', () => {
            corrSlider.disabled = !corrLock.checked;
            config.corruptionOverride = corrLock.checked ? parseFloat(corrSlider.value) : -1;
        });
        corrSlider.addEventListener('input', () => {
            corrNum.textContent = parseFloat(corrSlider.value).toFixed(2);
            if (corrLock.checked) config.corruptionOverride = parseFloat(corrSlider.value);
        });

        // Generic sliders
        [
            ['#dbg-eel-thresh',  '#dbg-eel-thresh-val',  'eelThreshold', 0.01],
            ['#dbg-eel-chance',  '#dbg-eel-chance-val',  'eelChance',    0.01],
            ['#dbg-eel-max',     '#dbg-eel-max-val',     'eelMax',       1],
            ['#dbg-anomaly',     '#dbg-anomaly-val',     'anomalyRate',  0.01],
        ].forEach(([inputSel, dispSel, key, step]) => {
            const input = el.querySelector(inputSel);
            const disp  = el.querySelector(dispSel);
            input.addEventListener('input', () => {
                const v = parseFloat(input.value);
                config[key] = v;
                disp.textContent = step < 1 ? v.toFixed(2) : String(Math.round(v));
            });
        });

        el.querySelector('#dbg-force-eels').addEventListener('click', () => {
            this.mapGenerator.forceSpawnEels(this._playerPos.x, this._playerPos.z);
        });
    }

    toggle() {
        this.visible = !this.visible;
        this.el.style.display = this.visible ? 'block' : 'none';
        if (this.visible  && this.onOpen)  this.onOpen();
        if (!this.visible && this.onClose) this.onClose();
    }

    update(playerPos, corruption) {
        this._playerPos = playerPos;
        if (!this.visible) return;
        this.el.querySelector('#dbg-pos-x').textContent      = playerPos.x.toFixed(1);
        this.el.querySelector('#dbg-pos-z').textContent      = playerPos.z.toFixed(1);
        this.el.querySelector('#dbg-corruption').textContent = corruption.toFixed(3);
        this.el.querySelector('#dbg-eel-count').textContent  = this.mapGenerator.activeEels.length;
        this.el.querySelector('#dbg-anom-count').textContent = this.mapGenerator.activeAnomalies.length;
    }
}
