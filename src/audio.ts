export class SoundEngine {
  unlock(): void {}
  playShotgun(_empowered = false): void {}
  playRifle(_empowered = false): void {}
  playHit(_kind: 'normal' | 'shield' | 'kill'): void {}
  playDash(): void {}
  playShove(): void {}
  playReload(): void {}
  playPlayerHit(): void {}
  playExplosion(): void {}
  playCasingClink(): void {}
  playGlassShatter(): void {}
  playWoodBreak(): void {}
  playCarIgnite(): void {}
}

export const sfx = new SoundEngine();
