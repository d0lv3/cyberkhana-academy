import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLang } from '../contexts/LangContext';
import { modulePath } from '../data/fundamentalsData';
import { getAllModules } from '../data/modulesData';
import { getOSModuleDoneCount } from '../services/progressService';
import { useJourney } from '../services/journeyService';
import { useXp } from '../services/xpService';
import { useStreak } from '../services/streakService';
import { IsoDefs } from '../components/iso/kit';
import SkillMatrix from '../components/skills/SkillMatrix';
import { ContinueCard, StartHereCard } from '../components/dashboard/PrimaryCard';
import LevelClimb from '../components/dashboard/LevelClimb';
import ModuleList from '../components/dashboard/ModuleList';
import StreakCard from '../components/dashboard/StreakCard';
import SpotlightCard from '../components/dashboard/SpotlightCard';
import { resolveSpotlightTarget } from '../components/dashboard/spotlightTarget';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { api } from '../services/api';
import type { MemberSpotlight } from '../backend/src/shared/spotlight';

/* ─── The dashboard ───
 *
 * Ordered by what the learner came for, not by what the app can measure.
 *
 *   1  the next thing to open and what comes after it, as two islands
 *   2  level, XP and rank, as a climb
 *   3  the other modules underway, the streak and the skills covered
 *
 * An admin's Spotlight (one course they want in front of everyone) sits
 * between 1 and 2: under what the learner came for, above everything else.
 *
 * Everybody gets the same three rows. Somebody who has finished nothing sees
 * the three subjects to begin with in the first, and no modules in the third:
 * the page has just told them to begin somewhere else.
 *
 * Each fact is said once. What the hero already holds is left out of the
 * modules, and anything more than a glance (the month, the goals, every level)
 * opens when it is asked for.
 */

const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLang();
  const location = useLocation();
  const ar = lang === 'ar';

  /* Sent here to see the levels (the level-up card or the profile): every
     such arrival has its own key, and each one opens the list. */
  const levelsRequest = (location.state as { focus?: string } | null)?.focus === 'levels' ? location.key : null;

  /* Where this learner is, read from their real progress and kept current. */
  const journey = useJourney();
  const { xp, level } = useXp();

  /* Live: the days arrive from the server after a push, so a value read once
     at mount would sit stale until the next navigation. */
  const streak = useStreak();

  /* The Spotlight, and where a newcomer should start. Fetched once a visit;
     a failure only means no card. The course itself is read from this
     browser's content, which can arrive after the page first draws, so
     the lookup runs again when a pull finishes. */
  const sync = useSyncStatus();
  const [spot, setSpot] = useState<MemberSpotlight | null>(null);
  useEffect(() => {
    let alive = true;
    api
      .get<MemberSpotlight>('/spotlight')
      .then((s) => alive && setSpot(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const spotTarget = useMemo(
    () => (spot?.spotlight ? resolveSpotlightTarget(spot.spotlight) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spot, journey.stopsDone, sync.loading, sync.revision]
  );
  const startPick = useMemo(
    () => (spot && spot.startHere.kind !== 'fundamentals' ? resolveSpotlightTarget(spot.startHere) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spot, sync.loading, sync.revision]
  );
  /* Nothing to show once it is closed, or once this member has finished
     the course it points at. */
  const showSpot =
    !!spot?.spotlight &&
    !spot.dismissed &&
    !!spotTarget &&
    spotTarget.state !== 'finished' &&
    // A newcomer already has this course as the big Start here card.
    !(!journey.started && startPick && startPick.kind === spotTarget.kind && startPick.id === spotTarget.id);
  const dismissSpot = useCallback(() => {
    const key = spot?.spotlight?.key;
    if (!key) return;
    setSpot((s) => (s ? { ...s, dismissed: true } : s));
    // Gone from the page at once; if the server misses it, it comes back next visit.
    api.post('/spotlight/dismiss', { key }).catch(() => undefined);
  }, [spot]);

  /* The card at the top: the lesson left open, or failing that the one thing
     we would have them take up. A learner with progress but nothing to resume
     (a fresh browser, progress pulled down from the server) still gets a way
     in rather than an empty hero. */
  const hero = journey.resume ?? journey.recommended;
  const next =
    journey.started && journey.recommended && journey.recommended.route !== hero?.route ? journey.recommended : null;

  /* The other modules this learner has started, or a few to begin when there
     are none. The hero's own two are left out. */
  const modules = useMemo(() => {
    const shown = [hero?.route, next?.route];
    const rest = getAllModules()
      .filter((m) => !shown.some((route) => route === modulePath(m) || route?.startsWith(`${modulePath(m)}/`)))
      .map((mod) => ({ mod, done: Math.min(getOSModuleDoneCount(mod.slug), mod.totalLessons) }));
    const share = (x: (typeof rest)[number]) => x.done / x.mod.totalLessons;
    const underway = rest.filter((x) => x.done > 0 && x.done < x.mod.totalLessons).sort((a, b) => share(b) - share(a));
    return {
      started: underway.length > 0,
      items: (underway.length ? underway : rest.filter((x) => x.done === 0)).slice(0, 3),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journey.stopsDone, sync.revision, hero?.route, next?.route]);
  const showModules = journey.started && modules.items.length > 0;

  const firstName = user?.displayName?.split(' ')[0] ?? (ar ? 'صديقي' : 'Student');

  return (
    <div className="space-y-12">
      {journey.started && hero ? (
        <ContinueCard target={hero} next={next} path={journey.path} />
      ) : (
        <StartHereCard
          tracks={journey.tracks}
          firstName={firstName}
          pick={startPick && !startPick.locked && startPick.state !== 'finished' ? startPick : null}
        />
      )}

      {showSpot && spot?.spotlight && spotTarget && (
        <SpotlightCard spotlight={spot.spotlight} target={spotTarget} lang={lang} onDismiss={dismissSpot} />
      )}

      <LevelClimb xp={xp} level={level} levelsRequest={levelsRequest} />

      <div className="grid gap-10 lg:grid-cols-2">
        <div className={`grid content-start gap-10 ${showModules ? 'md:max-lg:grid-cols-2' : ''}`}>
          {showModules && <ModuleList started={modules.started} items={modules.items} />}
          <StreakCard streak={streak} />
        </div>
        <SkillMatrix stamp={`${journey.stopsDone}-${sync.revision}`} />
      </div>

      {/* The light every island on this page is drawn with. */}
      <IsoDefs />
    </div>
  );
};

export default DashboardPage;
