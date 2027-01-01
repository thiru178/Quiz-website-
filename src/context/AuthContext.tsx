import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type { UserProfile, UserRole } from '../types/quiz';
import { FIELD_LIMITS } from '../utils/quizLogic';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  needsRoleSelection: boolean;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (name: string, email: string, password: string, role: UserRole) => Promise<void>;
  loginWithGoogle: (preferredRole?: UserRole) => Promise<void>;
  completeGoogleProfile: (role: UserRole, customName?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsRoleSelection, setNeedsRoleSelection] = useState(false);

  // Subscribe to Firebase Auth state changes first (auth readiness gate)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setNeedsRoleSelection(false);
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  // Only attach the user profile Firestore listener once authenticated
  useEffect(() => {
    if (!firebaseUser) return;

    const profileRef = doc(db, 'users', firebaseUser.uid);
    const unsubscribe = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
          setNeedsRoleSelection(false);
        } else {
          setProfile(null);
          setNeedsRoleSelection(true);
        }
        setAuthReady(true);
      },
      (error) => {
        setAuthReady(true);
        handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
      },
    );

    return unsubscribe;
  }, [firebaseUser]);

  async function createProfileDoc(user: User, name: string, role: UserRole): Promise<void> {
    const profileRef = doc(db, 'users', user.uid);
    const safeName = (name.trim() || user.displayName || user.email?.split('@')[0] || 'Learner').slice(
      0,
      FIELD_LIMITS.NAME_MAX,
    );
    const safeEmail = (user.email || '').slice(0, FIELD_LIMITS.EMAIL_MAX);

    try {
      await setDoc(profileRef, {
        uid: user.uid,
        name: safeName,
        email: safeEmail,
        role,
        totalScore: 0,
        stars: 0,
        bonusStars: 0,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
    }
  }

  async function loginWithEmail(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }

  async function signupWithEmail(
    name: string,
    email: string,
    password: string,
    role: UserRole,
  ): Promise<void> {
    const trimmedName = name.trim().slice(0, FIELD_LIMITS.NAME_MAX);
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
    }
    await createProfileDoc(cred.user, trimmedName, role);
  }

  async function loginWithGoogle(preferredRole?: UserRole): Promise<void> {
    const cred = await signInWithPopup(auth, googleProvider);
    const profileSnap = await getDoc(doc(db, 'users', cred.user.uid));
    if (!profileSnap.exists()) {
      if (preferredRole) {
        await createProfileDoc(
          cred.user,
          cred.user.displayName || cred.user.email?.split('@')[0] || 'Learner',
          preferredRole,
        );
      } else {
        setNeedsRoleSelection(true);
      }
    }
  }

  async function completeGoogleProfile(role: UserRole, customName?: string): Promise<void> {
    if (!auth.currentUser) return;
    await createProfileDoc(
      auth.currentUser,
      customName || auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Learner',
      role,
    );
  }

  async function logout(): Promise<void> {
    await signOut(auth);
  }

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        needsRoleSelection,
        loginWithEmail,
        signupWithEmail,
        loginWithGoogle,
        completeGoogleProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
