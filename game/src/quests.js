// quests.js — the five-stage story of relighting the Dawn Beacon, plus the
// objective marker every system (beacon, minimap, HUD arrow) points at.
import { PLACES, ELDER, BRAZIERS, CRYSTAL, SHRINE_ALTAR, DOCK, heightAt } from './world-data.js';

export const QUEST_STAGES = [
  {
    id: 'elder',
    title: 'The Dimming',
    objective: 'Speak with Elder Maren in Brindle Village',
    detail: 'The Dawn Beacon has gone dark. Elder Maren knows the old rite.',
  },
  {
    id: 'petals',
    title: 'Sunpetals',
    objective: 'Gather sunpetals in the eastern meadow',
    detail: 'Five glowing sunpetals will kindle the wayward braziers.',
    goal: 5,
  },
  {
    id: 'braziers',
    title: 'Wayward Flames',
    objective: 'Light the 3 wayward braziers',
    detail: 'Windmill Hill, Ember Grove and Pilgrim Pass. Press E at each brazier.',
    goal: 3,
  },
  {
    id: 'crystal',
    title: 'The Dawn Crystal',
    objective: 'Sail to Lighthouse Isle and claim the Dawn Crystal',
    detail: 'Take the boat from Brindle Harbor. Press E to board, W to sail, A/D to steer.',
  },
  {
    id: 'return',
    title: 'First Light',
    objective: 'Return the Dawn Crystal to the Shrine of First Light',
    detail: 'Carry the crystal home and set it on the altar. Press E at the shrine.',
  },
  {
    id: 'done',
    title: 'Dawn Restored',
    objective: 'The beacon burns again — explore the isles freely',
    detail: 'Hunt the remaining star shards, sail the coast, watch the sunset.',
  },
];

export function createQuestState() {
  return {
    stageIndex: 0,
    petals: 0,
    braziersLit: 0,
    hasCrystal: false,
    finished: false,
    startedAt: performance.now(),
    finishedAt: 0,
  };
}

export const currentStage = (quest) => QUEST_STAGES[quest.stageIndex];

export function objectiveTarget(quest, player) {
  const stage = currentStage(quest);
  const at = (x, z) => ({ x, z, y: Math.max(heightAt(x, z), 0) });
  switch (stage.id) {
    case 'elder': return { ...at(ELDER.x, ELDER.z), label: 'Elder Maren' };
    case 'petals': return { ...at(PLACES.meadow.x, PLACES.meadow.z), label: 'Sunpetal Meadow' };
    case 'braziers': {
      const next = BRAZIERS.filter((b) => !b.lit)
        .sort((a, b) => Math.hypot(a.x - player.x, a.z - player.z) - Math.hypot(b.x - player.x, b.z - player.z))[0];
      return next ? { ...at(next.x, next.z), label: next.name } : at(PLACES.shrine.x, PLACES.shrine.z);
    }
    case 'crystal':
      return player.sailing
        ? { ...at(CRYSTAL.x, CRYSTAL.z), label: 'Dawn Crystal' }
        : { ...at(DOCK.x, DOCK.z), label: 'Brindle Harbor boat' };
    case 'return': return { ...at(SHRINE_ALTAR.x, SHRINE_ALTAR.z), label: 'Shrine of First Light' };
    default: return { ...at(PLACES.lighthouse.x, PLACES.lighthouse.z), label: 'Lighthouse Isle' };
  }
}

export function questProgressText(quest) {
  const stage = currentStage(quest);
  if (stage.id === 'petals') return `${quest.petals} / ${stage.goal} sunpetals`;
  if (stage.id === 'braziers') return `${quest.braziersLit} / ${stage.goal} braziers lit`;
  if (stage.id === 'crystal' && quest.hasCrystal) return 'Crystal claimed';
  return '';
}
