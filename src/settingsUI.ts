import { DEFAULT_SETTINGS, EnemyArchetype, GameSettings } from './types';

type TabKey = 'gunplay' | 'ai' | 'world' | 'camera';

interface SliderDef {
  key: keyof GameSettings;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  needsRegen?: boolean;
}

const TAB_SLIDERS: Record<TabKey, SliderDef[]> = {
  gunplay: [
    {
      key: 'playerMoveSpeed',
      label: 'Player Move Speed',
      min: 2.5,
      max: 7.5,
      step: 0.1,
      format: (v) => `${v.toFixed(1)} u/s`
    },
    {
      key: 'firingSpeedMul',
      label: 'Firing Move Speed',
      min: 0.35,
      max: 1.05,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'rifleFireInterval',
      label: 'Heavy Rifle Fire Rate',
      min: 0.155,
      max: 0.465,
      step: 0.005,
      format: (v) => `${v.toFixed(3)}s`
    },
    {
      key: 'impactForceMul',
      label: 'Shot Impact & Stagger',
      min: 0.5,
      max: 1.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'hitVignetteStrength',
      label: 'Hit Vignette Intensity',
      min: 0.5,
      max: 1.5,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'shotgunEffectiveRange',
      label: 'Shotgun Effective Range',
      min: 4.5,
      max: 13.5,
      step: 0.5,
      format: (v) => `${v.toFixed(1)} u`
    },
    {
      key: 'rifleEffectiveRange',
      label: 'Rifle Effective Range',
      min: 7.75,
      max: 23.25,
      step: 0.25,
      format: (v) => `${v.toFixed(2)} u`
    },
    {
      key: 'groundSpreadScale',
      label: 'Ground Spread Scale',
      min: 1.1,
      max: 3.3,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'pistolTurnSpeed',
      label: 'Pistol Turn Speed',
      min: 11,
      max: 33,
      step: 0.5,
      format: (v) => `${v.toFixed(1)} rad/s`
    },
    {
      key: 'rifleTurnSpeed',
      label: 'Rifle Turn Speed',
      min: 9,
      max: 27,
      step: 0.5,
      format: (v) => `${v.toFixed(1)} rad/s`
    },
    {
      key: 'aimSettleSpeed',
      label: 'Aim Settle Speed',
      min: 0.5,
      max: 1.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'hitFlinchForce',
      label: 'Enemy Hit Flinch Force',
      min: 0.5,
      max: 1.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'pistolMagSize',
      label: 'Pistol Magazine Size',
      min: 3,
      max: 9,
      step: 1,
      format: (v) => `${Math.round(v)} rds`
    },
    {
      key: 'rifleMagSize',
      label: 'Rifle Magazine Size',
      min: 15,
      max: 45,
      step: 1,
      format: (v) => `${Math.round(v)} rds`
    },
    {
      key: 'reloadTime',
      label: 'Tactical Reload Time',
      min: 0.7,
      max: 2.1,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}s`
    },
    {
      key: 'dashCooldown',
      label: 'Dash Cooldown',
      min: 0.9,
      max: 2.7,
      step: 0.1,
      format: (v) => `${v.toFixed(1)}s`
    }
  ],
  ai: [
    {
      key: 'rusherHp',
      label: 'Rusher HP',
      min: 28,
      max: 82,
      step: 1,
      format: (v) => `${Math.round(v)} HP`
    },
    {
      key: 'rusherSpeed',
      label: 'Rusher Sprint Speed',
      min: 2.5,
      max: 7.5,
      step: 0.1,
      format: (v) => `${v.toFixed(1)} u/s`
    },
    {
      key: 'shieldHeatCapacity',
      label: 'Shield Heat Limit',
      min: 180,
      max: 540,
      step: 10,
      format: (v) => `${Math.round(v)}`
    },
    {
      key: 'shieldRestDuration',
      label: 'Shield Cooldown Open',
      min: 2.0,
      max: 6.0,
      step: 0.25,
      format: (v) => `${v.toFixed(2)}s`
    },
    {
      key: 'heavyAimTime',
      label: 'Heavy Aim Time',
      min: 0.25,
      max: 0.75,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}s`
    },
    {
      key: 'heavyArmorCapacity',
      label: 'Heavy Armor Capacity',
      min: 160,
      max: 480,
      step: 10,
      format: (v) => `${Math.round(v)} HP`
    },
    {
      key: 'enemyProjectileSpeedMul',
      label: 'Enemy Projectile Speed',
      min: 0.8,
      max: 2.4,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'enemyAccuracy',
      label: 'Enemy Accuracy (Spread)',
      min: 0.9,
      max: 2.7,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'enemyCourage',
      label: 'Enemy Courage / Morale',
      min: 0.7,
      max: 2.1,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    }
  ],
  world: [
    {
      key: 'arenaSize',
      label: 'Arena Size',
      min: 50,
      max: 150,
      step: 5,
      format: (v) => `${Math.round(v)}×${Math.round(v)}`,
      needsRegen: true
    },
    {
      key: 'dirtGrassDensity',
      label: 'Dirt / Grass Density',
      min: 0.825,
      max: 2.475,
      step: 0.025,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'treeHeightScale',
      label: 'Tree Height Scale',
      min: 0.7,
      max: 2.1,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'canopyFadeOpacity',
      label: 'Canopy Fade Opacity',
      min: 0.15,
      max: 0.45,
      step: 0.01,
      format: (v) => `${Math.round(v * 100)}%`
    }
  ],
  camera: [
    {
      key: 'cameraLookAhead',
      label: 'Camera Look-Ahead',
      min: 0.7,
      max: 2.1,
      step: 0.1,
      format: (v) => `${v.toFixed(1)} u`
    },
    {
      key: 'cameraKickback',
      label: 'Camera Kickback Strength',
      min: 0.2,
      max: 0.6,
      step: 0.02,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'renderHeight',
      label: 'Pixel Render Height',
      min: 240,
      max: 720,
      step: 30,
      format: (v) => `${Math.round(v)}p`
    }
  ]
};

export class SettingsUI {
  private readonly panel = document.getElementById('settings-panel')!;
  private readonly body = document.getElementById('settings-body')!;
  private readonly rootEl = document.getElementById('game-root')!;
  private readonly tabBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));

  private activeTab: TabKey = 'gunplay';
  private copyResetTimer = 0;
  isOpen = false;

  constructor(
    private readonly settings: GameSettings,
    private readonly callbacks: {
      onSettingChanged: (key: keyof GameSettings, needsRegen: boolean) => void;
      onRegenerateMap: () => void;
      onReset: () => void;
      onSandboxSpawn: (archetype: EnemyArchetype, count: number) => void;
      onSandboxNextWave: () => void;
      onSandboxClearAll: () => void;
      onSandboxHeal: () => void;
    }
  ) {
    // Stop pointer events inside settings panel from firing weapons
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
      this.panel.addEventListener(ev, (e) => e.stopPropagation());
    }

    for (const btn of this.tabBtns) {
      btn.addEventListener('click', () => {
        this.activeTab = (btn.dataset.tab as TabKey) || 'gunplay';
        for (const b of this.tabBtns) b.classList.toggle('active', b === btn);
        this.renderTab();
      });
    }

    document.getElementById('btn-regen-map')!.addEventListener('click', () => {
      this.callbacks.onRegenerateMap();
    });
    const resetBtn = document.getElementById('btn-reset-settings')!;
    const actionsEl = this.panel.querySelector('.settings-actions');
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'action-btn subtle';
    copyBtn.textContent = 'Copy JSON';
    copyBtn.addEventListener('click', () => {
      const json = JSON.stringify(this.settings, null, 2);
      const showCopied = (): void => {
        copyBtn.textContent = 'Copied!';
        if (this.copyResetTimer) window.clearTimeout(this.copyResetTimer);
        this.copyResetTimer = window.setTimeout(() => {
          copyBtn.textContent = 'Copy JSON';
          this.copyResetTimer = 0;
        }, 1200);
      };
      const fallbackCopy = (): void => {
        const ta = document.createElement('textarea');
        ta.value = json;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
        } finally {
          document.body.removeChild(ta);
        }
        showCopied();
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(json).then(showCopied, fallbackCopy);
      } else {
        fallbackCopy();
      }
    });
    if (actionsEl) {
      actionsEl.insertBefore(copyBtn, resetBtn);
    } else {
      resetBtn.parentElement?.insertBefore(copyBtn, resetBtn);
    }

    resetBtn.addEventListener('click', () => {
      Object.assign(this.settings, DEFAULT_SETTINGS);
      this.renderTab();
      this.callbacks.onReset();
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      this.setOpen(false);
    });

    const sandboxEl = document.createElement('div');
    sandboxEl.className = 'settings-sandbox';
    const sandboxHeader = document.createElement('div');
    sandboxHeader.className = 'sandbox-header';
    sandboxHeader.textContent = 'TEST SANDBOX';
    const sandboxGrid = document.createElement('div');
    sandboxGrid.className = 'sandbox-grid';

    const sandboxActions: Array<{ label: string; cls?: string; onClick: () => void }> = [
      { label: '+6 Rushers', onClick: () => this.callbacks.onSandboxSpawn('rusher', 6) },
      { label: '+1 Shield', onClick: () => this.callbacks.onSandboxSpawn('shield', 1) },
      { label: '+1 Heavy', onClick: () => this.callbacks.onSandboxSpawn('heavy', 1) },
      { label: '+1 Grenadier', onClick: () => this.callbacks.onSandboxSpawn('grenadier', 1) },
      { label: 'Next Wave', cls: 'subtle', onClick: () => this.callbacks.onSandboxNextWave() },
      { label: 'Clear All', cls: 'warn', onClick: () => this.callbacks.onSandboxClearAll() },
      { label: 'Heal 100%', onClick: () => this.callbacks.onSandboxHeal() }
    ];

    for (const item of sandboxActions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = item.cls ? `action-btn ${item.cls}` : 'action-btn';
      b.textContent = item.label;
      b.addEventListener('click', item.onClick);
      sandboxGrid.appendChild(b);
    }

    sandboxEl.append(sandboxHeader, sandboxGrid);
    this.panel.appendChild(sandboxEl);

    this.renderTab();
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.panel.classList.toggle('hidden', !open);
    this.rootEl.classList.toggle('settings-open', open);
    if (open) this.renderTab();
  }

  private renderTab(): void {
    this.body.innerHTML = '';
    const defs = TAB_SLIDERS[this.activeTab];

    for (const def of defs) {
      const row = document.createElement('div');
      row.className = 'setting-row';

      const top = document.createElement('div');
      top.className = 'setting-top';

      const label = document.createElement('span');
      label.className = 'setting-label';
      label.textContent = def.label;

      const valEl = document.createElement('span');
      valEl.className = 'setting-val';
      const curVal = Number(this.settings[def.key]);
      valEl.textContent = def.format(curVal);

      top.append(label, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(curVal);

      input.addEventListener('input', () => {
        const nextVal = parseFloat(input.value);
        (this.settings[def.key] as number) = nextVal;
        valEl.textContent = def.format(nextVal);
        if (!def.needsRegen) {
          this.callbacks.onSettingChanged(def.key, false);
        }
      });

      input.addEventListener('change', () => {
        const nextVal = parseFloat(input.value);
        (this.settings[def.key] as number) = nextVal;
        valEl.textContent = def.format(nextVal);
        this.callbacks.onSettingChanged(def.key, Boolean(def.needsRegen));
      });

      row.append(top, input);
      this.body.appendChild(row);
    }

    if (this.activeTab === 'camera') {
      const toggleRow = document.createElement('label');
      toggleRow.className = 'setting-toggle-row';
      const lbl = document.createElement('span');
      lbl.textContent = 'Show Barrel Turn-Lag Marker';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = this.settings.showBarrelLead;
      cb.addEventListener('change', () => {
        this.settings.showBarrelLead = cb.checked;
        this.callbacks.onSettingChanged('showBarrelLead', false);
      });
      toggleRow.append(lbl, cb);
      this.body.appendChild(toggleRow);
    }

    const note = document.createElement('div');
    note.className = 'setting-note';
    note.textContent =
      this.activeTab === 'world'
        ? 'Arena Size rebuilds Vilnius Town Hall Square. Grass Density, Tree Height, and Canopy Fade update live.'
        : this.activeTab === 'ai'
          ? 'Tune Rusher pace, Shield heat, Heavy aim/armor, projectile speed, spread, and morale live.'
          : this.activeTab === 'gunplay'
            ? 'Tune base speed, Firing Stance slowdown, weapon effective ranges, and ground scatter live.'
            : 'Camera Look-Ahead shifts view subtly toward mouse aim; Kickback nudges opposite shot direction.';
    this.body.appendChild(note);
  }
}
