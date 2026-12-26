import { PILLAR_BY_ID, type PillarId } from '../../services/skillMatrixService';
import {
  defensiveArt,
  fundamentalsArt,
  networkingArt,
  offensiveArt,
  osArt,
  programmingArt,
  type ObjectArt,
} from '../iso/objects';

/** The island each subject is drawn as. Names and colours are the skill
 *  matrix's own, so a lesson and the tower it fills look like one thing. */
const ART: Record<PillarId, ObjectArt> = {
  programming: programmingArt,
  networking: networkingArt,
  systems: osArt,
  offensive: offensiveArt,
  defensive: defensiveArt,
  fundamentals: fundamentalsArt,
};

export const subjectMeta = (id: PillarId) => ({
  art: ART[id],
  color: PILLAR_BY_ID[id].color,
  label: PILLAR_BY_ID[id].label,
});
