// SINGLE SOURCE OF TRUTH for the six playable characters.
// Edit name / color / look / stats to match your real friends.
//   look.feature: spiky | cap | afro | beanie | pigtails | glasses   (the signature silhouette)
//   look.build:   slim | wide
//   speed/jump/power are multipliers (keep within ~0.9-1.1 for balance)
export const CHARACTERS = [
  { id: 'friend-01', name: 'Friend 1', color: '#ff5d73', speed: 1.05, jump: 1.0, power: 0.95, trait: 'Fast, light hitter',
    look: { skin: '#f1c27d', hair: '#2b1d14', shirt: '#ff5d73', pants: '#2f3a6b', accent: '#ffd166', feature: 'spiky', build: 'slim' } },
  { id: 'friend-02', name: 'Friend 2', color: '#42e8f5', speed: 1.0, jump: 1.0, power: 1.0, trait: 'All-rounder',
    look: { skin: '#e0ac69', hair: '#5a3825', shirt: '#2aa7b8', pants: '#33334d', accent: '#ff7a3d', feature: 'cap', build: 'slim' } },
  { id: 'friend-03', name: 'Friend 3', color: '#ffb347', speed: 0.93, jump: 0.97, power: 1.12, trait: 'Slow but hits hard',
    look: { skin: '#8d5524', hair: '#1a1210', shirt: '#e08a1e', pants: '#3b2f2f', accent: '#fff1a8', feature: 'afro', build: 'wide' } },
  { id: 'friend-04', name: 'Friend 4', color: '#7cff8a', speed: 1.0, jump: 1.06, power: 0.95, trait: 'Floaty jumper',
    look: { skin: '#f5d0a9', hair: '#6b4a2b', shirt: '#3fbf55', pants: '#27402c', accent: '#b6ff6a', feature: 'beanie', build: 'slim' } },
  { id: 'friend-05', name: 'Friend 5', color: '#c58bff', speed: 1.08, jump: 0.98, power: 0.9, trait: 'Speedster, fragile punches',
    look: { skin: '#c68642', hair: '#2a1a3a', shirt: '#9b5de5', pants: '#2c2250', accent: '#ff9ad5', feature: 'pigtails', build: 'slim' } },
  { id: 'friend-06', name: 'Friend 6', color: '#f5f4ff', speed: 0.96, jump: 1.0, power: 1.05, trait: 'Sturdy brawler',
    look: { skin: '#ffdbac', hair: '#3a3a3a', shirt: '#dcdcf2', pants: '#4a4a66', accent: '#42e8f5', feature: 'glasses', build: 'wide' } }
];
export const CHAR_BY_ID = new Map(CHARACTERS.map(c => [c.id, c]));
