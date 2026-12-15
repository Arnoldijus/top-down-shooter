import {
  clearSavedDefaults,
  DEFAULT_SCAR_CONFIG,
  DEFAULT_SETTINGS,
  EchoTunableKey,
  EnemyArchetype,
  extractEchoTuningMap,
  FACTORY_ECHO_POOL,
  GameSettings,
  loadSavedDefaults,
  resetEchoPoolToFactory,
  saveDefaultsToStorage,
  ScarTuningConfig,
  updateEchoDescription,
  WEAPON_ECHO_POOL,
  WeaponEchoDef
} from './types';

type BaseTabKey = 'gunplay' | 'ai' | 'world' | 'camera';
type TabKey = BaseTabKey | 'echoes' | 'scars';

interface SliderDef {
  key: keyof GameSettings;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  needsRegen?: boolean;
}

interface ScarSliderDef {
  key: keyof ScarTuningConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

interface EchoSliderDef {
  key: EchoTunableKey;
  label: string;
  min: number;
  max: number;
  step: number;
  neutral: number;
  format: (v: number) => string;
}

const SCAR_SLIDERS: ScarSliderDef[] = [
  {
    key: 'scarStrengthMul',
    label: 'Scar Fusion Strength',
    min: 0.1,
    max: 1.05,
    step: 0.05,
    format: (v) => `${Math.round(v * 100)}%`
  },
  {
    key: 'evolutionsPerResonance',
    label: 'Evolutions Per Resonance',
    min: 1,
    max: 4,
    step: 1,
    format: (v) => `${Math.round(v)}`
  },
  {
    key: 'resonanceDamageBonus',
    label: 'Resonance Damage / Lvl',
    min: 0.02,
    max: 0.15,
    step: 0.01,
    format: (v) => `+${Math.round(v * 100)}%`
  },
  {
    key: 'resonanceReloadBonus',
    label: 'Resonance Reload & Heat / Lvl',
    min: 0.01,
    max: 0.5,
    step: 0.01,
    format: (v) => `-${Math.round(v * 100)}%`
  },
  {
    key: 'synergyLongDamageMul',
    label: 'Long Synergy Damage',
    min: 1.0,
    max: 3.0,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'synergyLongSpreadMul',
    label: 'Long Synergy Spread',
    min: 0.1,
    max: 1.0,
    step: 0.05,
    format: (v) => `${Math.round(v * 100)}%`
  },
  {
    key: 'synergyShortKnockbackMul',
    label: 'Short Synergy Knockback',
    min: 0.1,
    max: 1.8,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'synergyShortDamageMul',
    label: 'Short Synergy Damage',
    min: 1.0,
    max: 5.0,
    step: 0.05,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'synergyHybridReloadMul',
    label: 'Hybrid Synergy Reload',
    min: 0.5,
    max: 3.0,
    step: 0.05,
    format: (v) => `${Math.round(v * 100)}%`
  },
  {
    key: 'heatCoolRate',
    label: 'Normal Heat Cool Rate',
    min: 1,
    max: 60,
    step: 1,
    format: (v) => `${Math.round(v)}/s`
  },
  {
    key: 'overheatCoolRate',
    label: 'Overheat Cool Rate',
    min: 1,
    max: 80,
    step: 1,
    format: (v) => `${Math.round(v)}/s`
  }
];

const ECHO_STAT_SLIDERS: EchoSliderDef[] = [
  {
    key: 'weight',
    label: 'Drop Weight',
    min: 2,
    max: 60,
    step: 1,
    neutral: -1,
    format: (v) => `${Math.round(v)}`
  },
  {
    key: 'damageMul',
    label: 'Damage Multiplier',
    min: 0.5,
    max: 2.5,
    step: 0.05,
    neutral: 1,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'spreadMul',
    label: 'Spread Multiplier',
    min: 0.2,
    max: 1.8,
    step: 0.05,
    neutral: 1,
    format: (v) => `${Math.round(v * 100)}%`
  },
  {
    key: 'fireIntervalMul',
    label: 'Fire Interval Multiplier',
    min: 0.35,
    max: 2.0,
    step: 0.05,
    neutral: 1,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'magMul',
    label: 'Magazine Multiplier',
    min: 0.5,
    max: 4.0,
    step: 0.1,
    neutral: 1,
    format: (v) => `${v.toFixed(1)}x`
  },
  {
    key: 'reloadMul',
    label: 'Reload Time Multiplier',
    min: 0.4,
    max: 2.5,
    step: 0.05,
    neutral: 1,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'rangeMul',
    label: 'Effective Range Multiplier',
    min: 0.6,
    max: 2.0,
    step: 0.05,
    neutral: 1,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'knockbackMul',
    label: 'Knockback Multiplier',
    min: 0.5,
    max: 2.5,
    step: 0.05,
    neutral: 1,
    format: (v) => `${v.toFixed(2)}x`
  },
  {
    key: 'heatPerShot',
    label: 'Heat Per Shot',
    min: 0,
    max: 40,
    step: 1,
    neutral: 0,
    format: (v) => `+${Math.round(v * 10) / 10}`
  },
  {
    key: 'burstCount',
    label: 'Burst Count',
    min: 1,
    max: 2,
    step: 1,
    neutral: 1,
    format: (v) => `${Math.round(v)} rd`
  }
];

const TAB_SLIDERS: Record<BaseTabKey, SliderDef[]> = {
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
  private readonly tabBtns: HTMLButtonElement[];

  private activeTab: TabKey = 'gunplay';
  private selectedEchoId: string = WEAPON_ECHO_POOL[0].id;
  private copyResetTimer = 0;
  private saveResetTimer = 0;
  private resetEverythingConfirm = false;
  private resetEverythingTimer = 0;
  private dangerResetBtn!: HTMLButtonElement;
  isOpen = false;

  constructor(
    private readonly settings: GameSettings,
    private readonly scarConfig: ScarTuningConfig,
    private readonly callbacks: {
      onSettingChanged: (key: keyof GameSettings, needsRegen: boolean) => void;
      onTuningChanged: () => void;
      onRegenerateMap: () => void;
      onReset: () => void;
      onSandboxSpawn: (archetype: EnemyArchetype, count: number) => void;
      onSandboxNextWave: () => void;
      onSandboxClearAll: () => void;
      onSandboxHeal: () => void;
      onSandboxSpawnEcho: () => void;
      onResetEverything: () => void;
    }
  ) {
    // Stop pointer events inside settings panel from firing weapons
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'wheel']) {
      this.panel.addEventListener(ev, (e) => e.stopPropagation());
    }

    const tabsEl = this.panel.querySelector('.settings-tabs');
    if (tabsEl) {
      for (const extra of [
        { tab: 'echoes' as TabKey, label: 'Echoes' },
        { tab: 'scars' as TabKey, label: 'Scars' }
      ]) {
        const tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'tab-btn';
        tb.dataset.tab = extra.tab;
        tb.setAttribute('role', 'tab');
        tb.textContent = extra.label;
        tabsEl.appendChild(tb);
      }
    }
    this.tabBtns = Array.from(this.panel.querySelectorAll<HTMLButtonElement>('.tab-btn'));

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

    const headerEl = this.panel.querySelector('.settings-header');
    const actionsEl = this.panel.querySelector('.settings-actions');
    const resetBtn = document.getElementById('btn-reset-settings')!;
    const closeBtn = document.getElementById('btn-close-settings')!;

    // Move close button to top-right header row so action buttons sit cleanly on row 2
    if (headerEl && actionsEl && closeBtn.parentElement === actionsEl) {
      headerEl.insertBefore(closeBtn, actionsEl);
    }

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'action-btn save';
    saveBtn.textContent = 'Save Default';
    saveBtn.title = 'Save settings, Echoes & Scars to browser localStorage';
    saveBtn.addEventListener('click', () => {
      const ok = saveDefaultsToStorage({
        settings: { ...this.settings },
        scarConfig: { ...this.scarConfig },
        echoTuning: extractEchoTuningMap()
      });
      saveBtn.textContent = ok ? 'Saved!' : 'Blocked';
      if (this.saveResetTimer) window.clearTimeout(this.saveResetTimer);
      this.saveResetTimer = window.setTimeout(() => {
        saveBtn.textContent = 'Save Default';
        this.saveResetTimer = 0;
      }, 1200);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'action-btn subtle';
    copyBtn.textContent = 'Copy JSON';
    copyBtn.addEventListener('click', () => {
      const json = JSON.stringify(
        {
          settings: this.settings,
          scarConfig: this.scarConfig,
          echoTuning: extractEchoTuningMap()
        },
        null,
        2
      );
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
        } catch {
          // Ignore clipboard execCommand restrictions
        } finally {
          document.body.removeChild(ta);
        }
        showCopied();
      };
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(json).then(showCopied, fallbackCopy);
        } else {
          fallbackCopy();
        }
      } catch {
        fallbackCopy();
      }
    });

    const factoryBtn = document.createElement('button');
    factoryBtn.type = 'button';
    factoryBtn.className = 'action-btn subtle';
    factoryBtn.textContent = 'Factory';
    factoryBtn.title = 'Clear saved defaults and restore original hardcoded values';
    factoryBtn.addEventListener('click', () => {
      clearSavedDefaults();
      Object.assign(this.settings, DEFAULT_SETTINGS);
      Object.assign(this.scarConfig, DEFAULT_SCAR_CONFIG);
      resetEchoPoolToFactory();
      this.renderTab();
      this.callbacks.onReset();
    });

    if (actionsEl) {
      actionsEl.insertBefore(saveBtn, resetBtn);
      actionsEl.insertBefore(copyBtn, resetBtn);
      actionsEl.appendChild(factoryBtn);
    } else {
      resetBtn.parentElement?.insertBefore(saveBtn, resetBtn);
      resetBtn.parentElement?.insertBefore(copyBtn, resetBtn);
      resetBtn.parentElement?.appendChild(factoryBtn);
    }

    resetBtn.title = 'Restore saved localStorage defaults (or factory defaults if none saved)';
    resetBtn.addEventListener('click', () => {
      loadSavedDefaults(this.settings, this.scarConfig);
      this.renderTab();
      this.callbacks.onReset();
    });
    closeBtn.addEventListener('click', () => {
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
      { label: 'Heal 100%', onClick: () => this.callbacks.onSandboxHeal() },
      { label: 'Spawn Random Echo', cls: 'echo', onClick: () => this.callbacks.onSandboxSpawnEcho() }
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

    const dangerEl = document.createElement('div');
    dangerEl.className = 'settings-danger-zone';
    const dangerBtn = document.createElement('button');
    dangerBtn.id = 'btn-reset-everything';
    dangerBtn.type = 'button';
    dangerBtn.className = 'danger-reset-btn';
    dangerBtn.textContent = 'RESET EVERYTHING (NEW GAME)';
    dangerBtn.title = 'Delete localStorage save and reset Vault, Run Echoes, Slots, Scars & Resonance';
    this.dangerResetBtn = dangerBtn;

    dangerBtn.addEventListener('click', () => {
      if (!this.resetEverythingConfirm) {
        this.resetEverythingConfirm = true;
        dangerBtn.textContent = 'CONFIRM WIPE ALL PROGRESS?';
        dangerBtn.classList.add('confirming');
        if (this.resetEverythingTimer) window.clearTimeout(this.resetEverythingTimer);
        this.resetEverythingTimer = window.setTimeout(() => {
          this.resetDangerConfirmState();
        }, 3000);
        return;
      }
      this.resetDangerConfirmState();
      this.setOpen(false);
      this.callbacks.onResetEverything();
    });

    dangerEl.appendChild(dangerBtn);
    this.panel.appendChild(dangerEl);

    this.renderTab();
  }

  private resetDangerConfirmState(): void {
    if (this.resetEverythingTimer) {
      window.clearTimeout(this.resetEverythingTimer);
      this.resetEverythingTimer = 0;
    }
    this.resetEverythingConfirm = false;
    if (this.dangerResetBtn) {
      this.dangerResetBtn.textContent = 'RESET EVERYTHING (NEW GAME)';
      this.dangerResetBtn.classList.remove('confirming');
    }
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    this.isOpen = open;
    this.panel.classList.toggle('hidden', !open);
    this.rootEl.classList.toggle('settings-open', open);
    if (!open) {
      this.resetDangerConfirmState();
    } else {
      this.renderTab();
    }
  }

  private renderTab(): void {
    this.body.innerHTML = '';

    if (this.activeTab === 'scars') {
      this.renderScarsTab();
      return;
    }
    if (this.activeTab === 'echoes') {
      this.renderEchoesTab();
      return;
    }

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

  private renderScarsTab(): void {
    for (const def of SCAR_SLIDERS) {
      const row = document.createElement('div');
      row.className = 'setting-row';

      const top = document.createElement('div');
      top.className = 'setting-top';

      const label = document.createElement('span');
      label.className = 'setting-label';
      label.textContent = def.label;

      const valEl = document.createElement('span');
      valEl.className = 'setting-val';
      const curVal = Number(this.scarConfig[def.key]);
      valEl.textContent = def.format(curVal);

      top.append(label, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(curVal);

      const applyVal = (nextVal: number): void => {
        this.scarConfig[def.key] = nextVal;
        valEl.textContent = def.format(nextVal);
        this.callbacks.onTuningChanged();
      };

      input.addEventListener('input', () => applyVal(parseFloat(input.value)));
      input.addEventListener('change', () => applyVal(parseFloat(input.value)));

      row.append(top, input);
      this.body.appendChild(row);
    }

    const note = document.createElement('div');
    note.className = 'setting-note';
    note.textContent =
      'All Scar fusion strength, Resonance scaling, Synergy multipliers, and heat cooling rates update equipped weapons & existing Scars live.';
    this.body.appendChild(note);
  }

  private renderEchoesTab(): void {
    let selectedEcho: WeaponEchoDef = WEAPON_ECHO_POOL[0];
    for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
      if (WEAPON_ECHO_POOL[i].id === this.selectedEchoId) {
        selectedEcho = WEAPON_ECHO_POOL[i];
        break;
      }
    }

    const selectorCard = document.createElement('div');
    selectorCard.className = 'echo-selector-card';

    const selectEl = document.createElement('select');
    selectEl.className = 'echo-select';
    selectEl.setAttribute('aria-label', 'Select Weapon Echo');

    const longGroup = document.createElement('optgroup');
    longGroup.label = 'Long Range';
    const shortGroup = document.createElement('optgroup');
    shortGroup.label = 'Short Range';

    for (let i = 0; i < WEAPON_ECHO_POOL.length; i++) {
      const e = WEAPON_ECHO_POOL[i];
      const opt = document.createElement('option');
      opt.value = e.id;
      opt.textContent = `${e.name} (w:${Math.round(e.weight)})`;
      if (e.id === selectedEcho.id) opt.selected = true;
      if (e.category === 'long_range') longGroup.appendChild(opt);
      else shortGroup.appendChild(opt);
    }
    selectEl.append(longGroup, shortGroup);
    selectEl.addEventListener('change', () => {
      this.selectedEchoId = selectEl.value;
      this.renderTab();
    });

    const previewRow = document.createElement('div');
    previewRow.className = 'echo-preview-row';

    const catTag = document.createElement('span');
    catTag.className = selectedEcho.category === 'long_range' ? 'echo-tag long' : 'echo-tag short';
    catTag.textContent = selectedEcho.category === 'long_range' ? 'LONG RANGE' : 'SHORT RANGE';

    const resetOneBtn = document.createElement('button');
    resetOneBtn.type = 'button';
    resetOneBtn.className = 'action-btn subtle echo-reset-btn';
    resetOneBtn.textContent = 'Reset Echo';
    resetOneBtn.addEventListener('click', () => {
      const factoryMatch = FACTORY_ECHO_POOL.find((f) => f.id === selectedEcho.id);
      if (factoryMatch) {
        Object.assign(selectedEcho, factoryMatch);
        this.renderTab();
        this.callbacks.onTuningChanged();
      }
    });

    previewRow.append(catTag, resetOneBtn);

    const previewDesc = document.createElement('div');
    previewDesc.className = 'echo-preview-desc';
    previewDesc.textContent = selectedEcho.description;

    selectorCard.append(selectEl, previewRow, previewDesc);
    this.body.appendChild(selectorCard);

    for (const def of ECHO_STAT_SLIDERS) {
      const row = document.createElement('div');
      row.className = 'setting-row';

      const top = document.createElement('div');
      top.className = 'setting-top';

      const curVal = Number(selectedEcho[def.key]);
      const label = document.createElement('span');
      label.className = 'setting-label';
      if (def.neutral >= 0 && Math.abs(curVal - def.neutral) > 1e-4) {
        label.classList.add('active-stat');
      }
      label.textContent = def.label;

      const valEl = document.createElement('span');
      valEl.className = 'setting-val';
      valEl.textContent = def.format(curVal);

      top.append(label, valEl);

      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(def.step);
      input.value = String(curVal);

      const applyVal = (rawVal: number): void => {
        let nextVal = rawVal;
        if (def.key === 'weight') nextVal = Math.max(1, Math.round(rawVal));
        else if (def.key === 'burstCount') nextVal = rawVal >= 1.5 ? 2 : 1;
        selectedEcho[def.key] = nextVal;
        valEl.textContent = def.format(nextVal);
        if (def.neutral >= 0) {
          label.classList.toggle('active-stat', Math.abs(nextVal - def.neutral) > 1e-4);
        }
        if (def.key !== 'weight') {
          updateEchoDescription(selectedEcho);
          previewDesc.textContent = selectedEcho.description;
        }
        this.callbacks.onTuningChanged();
      };

      input.addEventListener('input', () => applyVal(parseFloat(input.value)));
      input.addEventListener('change', () => applyVal(parseFloat(input.value)));

      row.append(top, input);
      this.body.appendChild(row);
    }

    const note = document.createElement('div');
    note.className = 'setting-note';
    note.textContent =
      'Sliders mutate the live WEAPON_ECHO_POOL immediately, affecting equipped Echoes, fused Scars, and future drops.';
    this.body.appendChild(note);
  }
}
