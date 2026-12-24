import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AcademyUser } from '../types';
import { api, ApiError } from '../services/api';
import { clearAccountCodeDrafts } from '../services/codeDrafts';
import {
  hydrateFromServer,
  setSyncEnabled,
  claimCachesFor,
  flushPendingSync,
  forgetServerBackedCaches,
  openCachedCopyFor,
} from '../services/syncService';
import { setOwnAuthor } from '../services/creatorDataService';
import { setAwardedXp, setStreakXp } from '../services/xpService';
import { flushPendingFeedback } from '../services/feedbackService';

interface ServerUser {
  id: string;
  email: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  googlePhotoUrl?: string;
  role: AcademyUser['role'];
  permissions?: string[];
  preferredLang: 'en' | 'ar';
  university?: string;
  country?: string;
  bio?: string;
  showBio?: boolean;
  showCertificates?: boolean;
  certificateName?: string;
  socials?: AcademyUser['socials'];
  tags?: AcademyUser['tags'];
  xpAward?: number;
  streakXp?: number;
  streakGoal?: number | null;
  streakAwarded?: number[];
  createdAt: string;
  termsAccepted?: boolean;
  creatorAgreementAccepted?: boolean;
}

/** What a sign-in answers with. */
interface SessionResponse {
  user: ServerUser;
  /** The account had a deletion request standing, and this sign-in withdrew it. */
  deletionCancelled?: boolean;
}

/** Something to tell the member about their account, once, on whatever page
 *  they land on (AccountNoticeHost shows it). */
export type AccountNotice =
  | { kind: 'deletion-scheduled'; scheduledFor: string }
  | { kind: 'deletion-cancelled' };

/** What the profile form may change in one save. */
export type ProfilePatch = Partial<
  Pick<AcademyUser, 'displayName' | 'bio' | 'university' | 'avatarUrl' | 'showBio' | 'showCertificates'>
> & {
  /** Each platform mapped to what was typed; '' clears that link. */
  socials?: Record<string, string>;
  /** The streak breakpoint being aimed at, set from the dashboard card. */
  streakGoal?: number;
};

interface AuthContextType {
  user: AcademyUser | null;
  isAuthenticated: boolean;
  /** True while the session is being restored or established. */
  isLoading: boolean;
  sessionError: boolean;
  retrySession: () => Promise<void>;
  /** Dev-only fallback session (backend rejects it unless ALLOW_DEV_LOGIN). */
  login: () => Promise<void>;
  /** Real sign-in: exchanges a Google ID token for a cookie session. */
  loginWithGoogle: (credential: string) => Promise<void>;
  /** Saves what is still waiting, signs out, then clears this account's
   *  caches. Resolves once the browser holds nothing of theirs to sync. */
  logout: () => Promise<void>;
  updateUser: (patch: Partial<AcademyUser>) => void;
  /** Claim or change the public handle. Awaited, and throws with the server's
   *  reason (taken / reserved / malformed) so the caller can show it. */
  updateUsername: (username: string) => Promise<void>;
  /** Save profile fields and wait for the server's answer, adopting the user
   *  it returns (social links come back normalised). Throws on refusal. */
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  /** Upload a new profile picture and show it. `onProgress` hears how much has
   *  been sent, from 0 to 1. Resolves to its address; throws if it was refused,
   *  leaving the picture as it was. */
  uploadPicture: (picture: Blob, onProgress: (sent: number) => void) => Promise<string>;
  /** Ask for this account to be deleted. On success the member is signed out
   *  (the server has already ended every session) and a notice says when.
   *  Throws with the server's reason, leaving the session as it was. */
  requestAccountDeletion: () => Promise<void>;
  accountNotice: AccountNotice | null;
  dismissAccountNotice: () => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  sessionError: false,
  retrySession: async () => {},
  login: async () => {},
  loginWithGoogle: async () => {},
  logout: async () => {},
  updateUser: () => {},
  updateUsername: async () => {},
  updateProfile: async () => {},
  uploadPicture: async () => '',
  requestAccountDeletion: async () => {},
  accountNotice: null,
  dismissAccountNotice: () => {},
});

function mapServerUser(u: ServerUser): AcademyUser {
  return {
    _id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    googlePhotoUrl: u.googlePhotoUrl,
    role: u.role,
    permissions: u.permissions,
    preferredLang: u.preferredLang,
    university: u.university,
    country: u.country,
    bio: u.bio,
    showBio: u.showBio ?? false,
    showCertificates: u.showCertificates ?? true,
    certificateName: u.certificateName,
    socials: u.socials ?? {},
    tags: u.tags ?? [],
    xpAward: u.xpAward ?? 0,
    streakXp: u.streakXp ?? 0,
    streakGoal: u.streakGoal ?? null,
    streakAwarded: u.streakAwarded ?? [],
    completedModulesCount: 0,
    completedLessonsCount: 0,
    totalLearningTimeMinutes: 0,
    createdAt: u.createdAt,
    termsAccepted: u.termsAccepted,
    creatorAgreementAccepted: u.creatorAgreementAccepted,
  };
}

/** Fields the server accepts on PATCH /auth/profile. */
const PROFILE_FIELDS = ['displayName', 'bio', 'university', 'preferredLang', 'avatarUrl'] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AcademyUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const sessionRequest = useRef(0);
  const [accountNotice, setAccountNotice] = useState<AccountNotice | null>(null);

  /* My own content is credited to whoever is signed in (see setOwnAuthor).
     Pages render behind AuthGate, which waits for the session, so this is in
     place before anything reads it. */
  useEffect(() => {
    setOwnAuthor(
      user
        ? {
            id: user._id,
            displayName: user.displayName,
            username: user.username,
            avatarUrl: user.avatarUrl,
          }
        : null
    );
  }, [user?._id, user?.displayName, user?.username, user?.avatarUrl]);

  /* Adopt a session. The local caches are made this account's BEFORE the user
     is set: setting it renders the app, and some of what renders reads the
     caches or sends from them straight away (unsent feedback is retried the
     moment someone is signed in). */
  const adopt = useCallback((serverUser: ServerUser) => {
    const next = mapServerUser(serverUser);
    const account = { id: next._id, displayName: next.displayName };
    claimCachesFor(account);
    setUser(next);
    return account;
  }, []);

  /* Hand the awarded XP to the scorer whenever the session changes. One place
     rather than every sign-in path, and it covers signing out too: null means
     zero, so the next account on this device does not inherit an award. */
  useEffect(() => {
    setAwardedXp(user?.xpAward ?? 0);
    setStreakXp(user?.streakXp ?? 0);
  }, [user?.xpAward, user?.streakXp]);

  /* Adopt a session and bring the account down. A device that already holds
     this account's copy opens from it at once, and the pull lands behind the
     page; anywhere else there is nothing to open from yet, so the pull is
     waited for. Either way it is the same pull. */
  const settle = useCallback(
    async (serverUser: ServerUser) => {
      const request = sessionRequest.current;
      const account = adopt(serverUser);
      const cached = await openCachedCopyFor(account.id);
      // Signed out or signed in again while the device was answering.
      if (request !== sessionRequest.current) return;
      const pulled = hydrateFromServer(account);
      if (!cached) await pulled;
    },
    [adopt]
  );

  const retrySession = useCallback(async () => {
    const ticket = ++sessionRequest.current;
    setIsLoading(true);
    setSessionError(false);
    try {
      const { user: serverUser } = await api.get<{ user: ServerUser }>('/auth/me');
      if (ticket !== sessionRequest.current) return;
      await settle(serverUser);
    } catch (error) {
      if (ticket !== sessionRequest.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setSyncEnabled(false);
      } else setSessionError(true);
    } finally {
      if (ticket === sessionRequest.current) setIsLoading(false);
    }
  }, [settle]);

  // Restore the cookie session without treating a connection failure as sign-out.
  useEffect(() => {
    void retrySession();
    return () => { sessionRequest.current++; };
  }, [retrySession]);

  useEffect(() => {
    if (!sessionError) return;
    const timer = setTimeout(() => void retrySession(), 10_000);
    const online = () => void retrySession();
    window.addEventListener('online', online);
    return () => { clearTimeout(timer); window.removeEventListener('online', online); };
  }, [sessionError, retrySession]);

  const establishSession = async ({ user: serverUser, deletionCancelled }: SessionResponse) => {
    await settle(serverUser);
    if (deletionCancelled) setAccountNotice({ kind: 'deletion-cancelled' });
  };

  const login = async () => {
    sessionRequest.current++;
    setSessionError(false);
    setIsLoading(true);
    try {
      await establishSession(await api.post<SessionResponse>('/auth/dev-login', {}));
    } catch (err) {
      console.error('Login failed:', err);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async (credential: string) => {
    sessionRequest.current++;
    setSessionError(false);
    setIsLoading(true);
    try {
      await establishSession(await api.post<SessionResponse>('/auth/google', { credential }));
    } catch (err) {
      console.error('Google login failed:', err);
      setUser(null);
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  /* In this order, and each step waited for. The session saves what this
     account still has waiting while it still can; only then is it ended; only
     then are the caches cleared. Clearing first would let a late push send an
     empty snapshot, and the server replaces progress, points and all, with
     whatever it is sent. */
  const logout = async () => {
    sessionRequest.current++;
    await flushPendingSync();
    await flushPendingFeedback().catch(() => {
      /* offline: the answer stays queued for this account's next sign-in */
    });
    setSyncEnabled(false);
    await api.post('/auth/logout').catch(() => {});
    forgetServerBackedCaches();
    setUser(null);
  };

  /* Sign-out's order, for the same reason, except that the server ends the
     session itself, along with every other one this account has. What is
     still waiting is saved first: signing in again within the grace period
     brings the account back, and it should come back with everything in it. */
  const requestAccountDeletion = async () => {
    await flushPendingSync();
    await flushPendingFeedback().catch(() => {
      /* offline: the answer stays queued, and goes if they come back */
    });
    const { deletionScheduledFor } = await api.post<{ deletionScheduledFor: string }>(
      '/auth/request-deletion'
    );
    sessionRequest.current++;
    if (user) clearAccountCodeDrafts(user._id);
    setSyncEnabled(false);
    forgetServerBackedCaches();
    setUser(null);
    setAccountNotice({ kind: 'deletion-scheduled', scheduledFor: deletionScheduledFor });
  };

  const updateUser = (patch: Partial<AcademyUser>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
    const serverPatch: Record<string, unknown> = {};
    for (const field of PROFILE_FIELDS) {
      if (patch[field] !== undefined) serverPatch[field] = patch[field];
    }
    if (Object.keys(serverPatch).length > 0) {
      api.patch('/auth/profile', serverPatch).catch((err) => {
        console.warn('Profile sync failed:', err);
      });
    }
  };

  /* Usernames are unique, so this one can't be optimistic like updateUser:
     the server is the only thing that knows whether a handle is free. We wait
     for its answer and adopt the user it returns. */
  const updateUsername = async (username: string) => {
    const { user: serverUser } = await api.patch<{ user: ServerUser }>('/auth/profile', {
      username,
    });
    setUser(mapServerUser(serverUser));
  };

  const updateProfile = async (patch: ProfilePatch) => {
    const { user: serverUser } = await api.patch<{ user: ServerUser }>('/auth/profile', patch);
    setUser(mapServerUser(serverUser));
  };

  const uploadPicture = async (picture: Blob, onProgress: (sent: number) => void) => {
    // The server never uses this name: it makes one of its own.
    const file = new File([picture], 'picture', { type: picture.type });
    const { avatarUrl } = await api.uploadWithProgress<{ avatarUrl: string }>(
      '/uploads/avatar',
      'picture',
      file,
      onProgress
    );
    setUser((prev) => (prev ? { ...prev, avatarUrl } : prev));
    return avatarUrl;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: user !== null,
        isLoading,
        sessionError,
        retrySession,
        login,
        loginWithGoogle,
        logout,
        updateUser,
        updateUsername,
        updateProfile,
        uploadPicture,
        requestAccountDeletion,
        accountNotice,
        dismissAccountNotice: () => setAccountNotice(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
