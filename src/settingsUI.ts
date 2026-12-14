import { DEFAULT_SETTINGS, GameSettings } from './types';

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
      key: 'pistolTurnSpeed',
      label: 'Pistol Turn Speed',
      min: 4.0,
      max: 18.0,
      step: 0.5,
      format: (v) => `${v.toFixed(1)} rad/s`
    },
    {
      key: 'rifleTurnSpeed',
      label: 'Rifle Turn Speed',
      min: 2.0,
      max: 12.0,
      step: 0.5,
      format: (v) => `${v.toFixed(1)} rad/s`
    },
    {
      key: 'aimSettleSpeed',
      label: 'Aim Settle Speed',
      min: 0.4,
      max: 2.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'hitFlinchForce',
      label: 'Enemy Hit Flinch Force',
      min: 0.2,
      max: 2.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'pistolMagSize',
      label: 'Pistol Magazine Size',
      min: 4,
      max: 16,
      step: 1,
      format: (v) => `${Math.round(v)} rds`
    },
    {
      key: 'rifleMagSize',
      label: 'Rifle Magazine Size',
      min: 10,
      max: 40,
      step: 1,
      format: (v) => `${Math.round(v)} rds`
    },
    {
      key: 'reloadTime',
      label: 'Tactical Reload Time',
      min: 0.6,
      max: 2.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}s`
    },
    {
      key: 'dashCooldown',
      label: 'Dash Cooldown',
      min: 0.8,
      max: 6.0,
      step: 0.2,
      format: (v) => `${v.toFixed(1)}s`
    }
  ],
  ai: [
    {
      key: 'enemyAccuracy',
      label: 'Enemy Accuracy (Spread)',
      min: 0.25,
      max: 1.8,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'enemyCourage',
      label: 'Enemy Courage / Morale',
      min: 0.25,
      max: 2.0,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    }
  ],
  world: [
    {
      key: 'arenaSize',
      label: 'Arena Size',
      min: 50,
      max: 200,
      step: 5,
      format: (v) => `${Math.round(v)}×${Math.round(v)}`,
      needsRegen: true
    },
    {
      key: 'dirtGrassDensity',
      label: 'Dirt / Grass Density',
      min: 0.2,
      max: 2.0,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    },
    {
      key: 'treeHeightScale',
      label: 'Tree Height Scale',
      min: 0.7,
      max: 1.5,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'canopyFadeOpacity',
      label: 'Canopy Fade Opacity',
      min: 0.1,
      max: 0.65,
      step: 0.05,
      format: (v) => `${Math.round(v * 100)}%`
    }
  ],
  camera: [
    {
      key: 'cameraLookAhead',
      label: 'Camera Look-Ahead',
      min: 0.0,
      max: 6.0,
      step: 0.2,
      format: (v) => `${v.toFixed(1)} u`
    },
    {
      key: 'cameraKickback',
      label: 'Camera Kickback Strength',
      min: 0.0,
      max: 2.2,
      step: 0.05,
      format: (v) => `${v.toFixed(2)}x`
    },
    {
      key: 'renderHeight',
      label: 'Pixel Render Height',
      min: 240,
      max: 540,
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
  isOpen = false;

  constructor(
    private readonly settings: GameSettings,
    private readonly callbacks: {
      onSettingChanged: (key: keyof GameSettings, needsRegen: boolean) => void;
      onRegenerateMap: () => void;
      onReset: () => void;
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
    document.getElementById('btn-reset-settings')!.addEventListener('click', () => {
      Object.assign(this.settings, DEFAULT_SETTINGS);
      this.renderTab();
      this.callbacks.onReset();
    });
    document.getElementById('btn-close-settings')!.addEventListener('click', () => {
      this.setOpen(false);
    });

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
          ? 'Accuracy tightens or widens enemy bullet spread. Courage controls resistance to suppression and flanking vs fallback.'
          : this.activeTab === 'gunplay'
            ? 'Pistol turns faster than Rifle; rapid turns or movement bloom spread before settling over ~0.35s.'
            : 'Camera Look-Ahead shifts view subtly toward mouse aim; Kickback nudges opposite shot direction.';
    this.body.appendChild(note);
  }
}
