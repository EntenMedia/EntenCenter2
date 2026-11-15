import React, { useCallback, useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Crown,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  HardDrive,
  Plus,
  KeyRound,
  Save,
} from 'lucide-react';
import {
  ALL_NAS_PROTOCOLS,
  CloudStorageProvider,
  EncryptedCloudVaultEnvelope,
  FSK_LEVELS,
  FskLevel,
  MediaKind,
  NAS_PROTOCOL_CATALOG,
  NasProtocolId,
  NasUser,
  UserDataStorageConfig,
  UserDataStorageMode,
  UserDataVaultPreview,
} from '../types/marcente';
import {
  CLOUD_VAULT_FILE_NAME,
  clearInMemoryDriveToken,
  downloadEncryptedCloudVaultFile,
  DriveBackupFileInfo,
  findEncryptedCloudVaultFile,
  GoogleDriveAuthExpiredError,
  signInWithGoogleForDrive,
  signOutGoogleForDrive,
  subscribeGoogleAuth,
  uploadEncryptedCloudVaultFile,
} from '../lib/googleDriveBackup';

interface AdminProfileEntry {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'family';
  fskLimit: FskLevel;
  createdAt?: string;
  avatarColor: string;
  avatarUrl?: string | null;
}

const FSK_DESCRIPTIONS: Record<FskLevel, string> = {
  0: 'FSK 0 · Nur Inhalte ab 0 Jahren (Kleinkind)',
  6: 'FSK 6 · Inhalte von FSK 0 bis 6',
  12: 'FSK 12 · Kinderprofil (Inhalte von FSK 0 bis 12)',
  16: 'FSK 16 · Inhalte von FSK 0 bis 16',
  18: 'FSK 18 · Alle Inhalte unbeschränkt freigegeben',
};

interface AdminViewProps {
  user: NasUser;
  token: string;
  onProfileUpdated: (newToken: string, updatedUser: NasUser) => void;
  onNasItemsAdded?: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  token,
  onProfileUpdated,
  onNasItemsAdded,
}) => {
  const [profiles, setProfiles] = useState<AdminProfileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [adminBusyUser, setAdminBusyUser] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const [showCreateProfile, setShowCreateProfile] = useState(false);
  const [createUsername, setCreateUsername] = useState('');
  const [createDisplayName, setCreateDisplayName] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<'family' | 'admin'>('family');
  const [createFskLimit, setCreateFskLimit] = useState<FskLevel>(12);
  const [creatingProfile, setCreatingProfile] = useState(false);

  const [nasItemTitle, setNasItemTitle] = useState('');
  const [nasItemKind, setNasItemKind] = useState<MediaKind>('movie');
  const [nasItemGenre, setNasItemGenre] = useState('');
  const [nasItemFsk, setNasItemFsk] = useState<FskLevel>(0);
  const [stagedNasItems, setStagedNasItems] = useState<
    Array<{ title: string; kind: MediaKind; genre: string; fsk: FskLevel }>
  >([]);
  const [addingNasItems, setAddingNasItems] = useState(false);
  const [nasAddError, setNasAddError] = useState<string | null>(null);
  const [nasAddNotice, setNasAddNotice] = useState<string | null>(null);

  const [savedAllowedProtocols, setSavedAllowedProtocols] = useState<NasProtocolId[]>([
    ...ALL_NAS_PROTOCOLS,
  ]);
  const [draftAllowedProtocols, setDraftAllowedProtocols] = useState<NasProtocolId[]>([
    ...ALL_NAS_PROTOCOLS,
  ]);
  const [loadingAuthMethods, setLoadingAuthMethods] = useState(true);
  const [savingAuthMethods, setSavingAuthMethods] = useState(false);
  const [authMethodsError, setAuthMethodsError] = useState<string | null>(null);
  const [authMethodsNotice, setAuthMethodsNotice] = useState<string | null>(null);

  // Nutzerdatenspeicherung (NAS vs. automatisch verschlüsselte Cloud + Cloud-Anmeldung)
  const [userStorageConfig, setUserStorageConfig] = useState<UserDataStorageConfig | null>(null);
  const [vaultPreview, setVaultPreview] = useState<UserDataVaultPreview | null>(null);
  const [loadingUserStorage, setLoadingUserStorage] = useState(true);
  const [savingUserStorage, setSavingUserStorage] = useState(false);
  const [storageModeDraft, setStorageModeDraft] = useState<UserDataStorageMode>('nas');
  const [cloudProviderDraft, setCloudProviderDraft] =
    useState<CloudStorageProvider>('google_drive');
  const [webdavUrlDraft, setWebdavUrlDraft] = useState('');
  const [webdavUsernameDraft, setWebdavUsernameDraft] = useState('');
  const [webdavSecretDraft, setWebdavSecretDraft] = useState('');
  const [showWebdavSecret, setShowWebdavSecret] = useState(false);
  const [webdavRemotePathDraft, setWebdavRemotePathDraft] = useState(
    '/marcente-userdata-vault.enc.json'
  );
  const [userStorageError, setUserStorageError] = useState<string | null>(null);
  const [userStorageNotice, setUserStorageNotice] = useState<string | null>(null);

  const [googleUser, setGoogleUser] = useState<FirebaseUser | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState(false);
  const [cloudVerifyBusy, setCloudVerifyBusy] = useState(false);
  const [cloudDriveFile, setCloudDriveFile] = useState<DriveBackupFileInfo | null>(null);
  const [pendingDriveOverwrite, setPendingDriveOverwrite] = useState<{
    existingFile: DriveBackupFileInfo;
    envelope: EncryptedCloudVaultEnvelope;
    activateCloudMode: boolean;
  } | null>(null);

  const loadProfiles = useCallback(async () => {
    if (user.role !== 'admin') {
      setProfiles([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/nas/profiles', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { profiles: AdminProfileEntry[] };
        setProfiles(data.profiles || []);
      } else {
        setProfiles([]);
      }
    } catch {
      setAdminError('Profile konnten nicht vom NAS geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [token, user.role]);

  const loadAllowedAuthMethods = useCallback(async () => {
    if (user.role !== 'admin') {
      setLoadingAuthMethods(false);
      return;
    }
    setLoadingAuthMethods(true);
    try {
      const res = await fetch('/api/nas/admin/nas-auth-methods', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { allowedProtocols?: NasProtocolId[] };
        if (Array.isArray(data.allowedProtocols) && data.allowedProtocols.length > 0) {
          setSavedAllowedProtocols(data.allowedProtocols);
          setDraftAllowedProtocols(data.allowedProtocols);
        }
      }
    } catch {
      setAuthMethodsError('Unterstützte NAS-Anmeldewege konnten nicht geladen werden.');
    } finally {
      setLoadingAuthMethods(false);
    }
  }, [token, user.role]);

  const loadUserStorageSettings = useCallback(async () => {
    if (user.role !== 'admin') {
      setLoadingUserStorage(false);
      return;
    }
    setLoadingUserStorage(true);
    try {
      const res = await fetch('/api/nas/admin/user-storage', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          config: UserDataStorageConfig;
          vaultPreview: UserDataVaultPreview;
        };
        setUserStorageConfig(data.config);
        setVaultPreview(data.vaultPreview);
        setStorageModeDraft(data.config.mode);
        setCloudProviderDraft(data.config.cloudProvider);
        setWebdavUrlDraft(data.config.webdavUrl || '');
        setWebdavUsernameDraft(data.config.webdavUsername || '');
        setWebdavRemotePathDraft(
          data.config.webdavRemotePath || '/marcente-userdata-vault.enc.json'
        );
      }
    } catch {
      setUserStorageError('Einstellungen zur Nutzerdatenspeicherung konnten nicht geladen werden.');
    } finally {
      setLoadingUserStorage(false);
    }
  }, [token, user.role]);

  useEffect(() => {
    const unsub = subscribeGoogleAuth((fbUser, accessToken) => {
      setGoogleUser(fbUser);
      setGoogleAccessToken(accessToken);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!googleAccessToken) return;
    let active = true;
    void findEncryptedCloudVaultFile(googleAccessToken)
      .then((fileInfo) => {
        if (active) setCloudDriveFile(fileInfo);
      })
      .catch(() => {
        // Ignorieren, falls Token abgelaufen ist
      });
    return () => {
      active = false;
    };
  }, [googleAccessToken]);

  useEffect(() => {
    void loadProfiles();
    void loadAllowedAuthMethods();
    void loadUserStorageSettings();
  }, [loadProfiles, loadAllowedAuthMethods, loadUserStorageSettings]);

  if (user.role !== 'admin') {
    return null;
  }

  const handleAdminUpdateProfile = async (
    targetUsername: string,
    payload: { fskLimit?: FskLevel; role?: 'admin' | 'family'; transferExclusive?: boolean },
    noticeText: string
  ) => {
    setAdminBusyUser(targetUsername);
    setAdminError(null);
    setAdminNotice(null);
    try {
      const res = await fetch(`/api/nas/admin/profiles/${encodeURIComponent(targetUsername)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        profiles?: AdminProfileEntry[];
        currentUser?: NasUser;
      };
      if (!res.ok) {
        setAdminError(data.error || 'Profil-Einstellung konnte nicht gespeichert werden.');
        return;
      }
      if (data.profiles) {
        setProfiles(data.profiles);
      }
      if (data.currentUser) {
        onProfileUpdated(token, data.currentUser);
      }
      setTransferTarget(null);
      setAdminNotice(noticeText);
    } catch {
      setAdminError('Verbindung zum NAS fehlgeschlagen.');
    } finally {
      setAdminBusyUser(null);
    }
  };

  const handleAdminCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingProfile) return;
    setAdminError(null);
    setAdminNotice(null);
    setCreatingProfile(true);
    try {
      const res = await fetch('/api/nas/admin/profiles', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          username: createUsername.trim(),
          displayName: createDisplayName.trim() || createUsername.trim(),
          password: createPassword,
          role: createRole,
          fskLimit: createFskLimit,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        profile?: AdminProfileEntry;
        profiles?: AdminProfileEntry[];
      };
      if (!res.ok) {
        setAdminError(data.error || 'Profil konnte nicht erstellt werden.');
        return;
      }
      if (data.profiles) {
        setProfiles(data.profiles);
      }
      setAdminNotice(
        `Profil „${data.profile?.displayName ?? createUsername}“ (FSK ${createFskLimit}) wurde auf dem NAS angelegt.`
      );
      setCreateUsername('');
      setCreateDisplayName('');
      setCreatePassword('');
      setCreateRole('family');
      setCreateFskLimit(12);
      setShowCreateProfile(false);
    } catch {
      setAdminError('Verbindung zum NAS beim Anlegen fehlgeschlagen.');
    } finally {
      setCreatingProfile(false);
    }
  };

  const handleAdminDeleteProfile = async (targetUsername: string) => {
    setAdminBusyUser(targetUsername);
    setAdminError(null);
    setAdminNotice(null);
    try {
      const res = await fetch(`/api/nas/admin/profiles/${encodeURIComponent(targetUsername)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { error?: string; profiles?: AdminProfileEntry[] };
      if (!res.ok) {
        setAdminError(data.error || 'Profil konnte nicht entfernt werden.');
        return;
      }
      if (data.profiles) {
        setProfiles(data.profiles);
      }
      setDeleteTarget(null);
      setAdminNotice(`Profil @${targetUsername} wurde vom NAS entfernt.`);
    } catch {
      setAdminError('Verbindung zum NAS beim Entfernen fehlgeschlagen.');
    } finally {
      setAdminBusyUser(null);
    }
  };

  const adminCount = profiles.filter((p) => p.role === 'admin').length;
  const protectedCount = profiles.filter((p) => (p.fskLimit ?? 18) < 18).length;

  const authMethodsDirty =
    draftAllowedProtocols.length !== savedAllowedProtocols.length ||
    draftAllowedProtocols.some((p) => !savedAllowedProtocols.includes(p));

  const handleToggleAllowedProtocol = (protoId: NasProtocolId) => {
    setAuthMethodsError(null);
    setAuthMethodsNotice(null);
    setDraftAllowedProtocols((prev) => {
      if (prev.includes(protoId)) {
        if (prev.length <= 1) {
          setAuthMethodsError('Mindestens ein NAS-Anmeldeweg muss für Benutzer aktiviert bleiben.');
          return prev;
        }
        return prev.filter((item) => item !== protoId);
      }
      return NAS_PROTOCOL_CATALOG.map((p) => p.id).filter(
        (id) => id === protoId || prev.includes(id)
      );
    });
  };

  const handleSaveAllowedAuthMethods = async (protocolsToSave?: NasProtocolId[]) => {
    const targetList = protocolsToSave ?? draftAllowedProtocols;
    if (targetList.length === 0) {
      setAuthMethodsError('Mindestens ein NAS-Anmeldeweg muss ausgewählt sein.');
      return;
    }
    setSavingAuthMethods(true);
    setAuthMethodsError(null);
    setAuthMethodsNotice(null);
    try {
      const res = await fetch('/api/nas/admin/nas-auth-methods', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ allowedProtocols: targetList }),
      });
      const data = (await res.json()) as {
        error?: string;
        allowedProtocols?: NasProtocolId[];
      };
      if (!res.ok || !data.allowedProtocols) {
        setAuthMethodsError(
          data.error || 'NAS-Anmeldewege konnten nicht auf dem NAS gespeichert werden.'
        );
        return;
      }
      setSavedAllowedProtocols(data.allowedProtocols);
      setDraftAllowedProtocols(data.allowedProtocols);
      setAuthMethodsNotice(
        `Gespeichert: ${data.allowedProtocols.length} von ${NAS_PROTOCOL_CATALOG.length} NAS-Anmeldewegen für Benutzer und Registrierungen freigegeben.`
      );
    } catch {
      setAuthMethodsError('Verbindung zum NAS beim Speichern fehlgeschlagen.');
    } finally {
      setSavingAuthMethods(false);
    }
  };

  const formatVaultBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
  };

  const uploadEnvelopeAndAcknowledge = async (
    accessToken: string,
    envelope: EncryptedCloudVaultEnvelope,
    existingFileId: string | null | undefined,
    fbAccount: { email: string | null; displayName: string | null; photoURL: string | null },
    activateCloudMode: boolean
  ) => {
    const uploaded = await uploadEncryptedCloudVaultFile(accessToken, envelope, existingFileId);
    setCloudDriveFile(uploaded);

    const ackRes = await fetch('/api/nas/admin/user-storage/cloud-sync-ack', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        cloudRemoteFileId: uploaded.id,
        cloudAccountEmail: fbAccount.email,
        cloudAccountName: fbAccount.displayName,
        cloudAccountPhotoUrl: fbAccount.photoURL,
        encryptedAt: envelope.encryptedAt,
        mode: activateCloudMode ? 'cloud' : undefined,
      }),
    });
    if (ackRes.ok) {
      const ackData = (await ackRes.json()) as {
        config: UserDataStorageConfig;
        vaultPreview: UserDataVaultPreview;
      };
      setUserStorageConfig(ackData.config);
      setVaultPreview(ackData.vaultPreview);
      if (activateCloudMode) {
        setStorageModeDraft('cloud');
      }
    }
    return uploaded;
  };

  const handleAdminCloudGoogleSignIn = async () => {
    setCloudAuthBusy(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      const { user: fbUser, accessToken } = await signInWithGoogleForDrive();
      setGoogleUser(fbUser);
      setGoogleAccessToken(accessToken);

      const existing = await findEncryptedCloudVaultFile(accessToken);
      setCloudDriveFile(existing);

      const saveRes = await fetch('/api/nas/admin/user-storage', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          mode: 'cloud',
          cloudProvider: 'google_drive',
          cloudAccountEmail: fbUser.email || fbUser.displayName || 'google-account',
          cloudAccountName: fbUser.displayName || fbUser.email || 'Google Konto',
          cloudAccountPhotoUrl: fbUser.photoURL || null,
          cloudRemoteFileId: existing?.id ?? null,
        }),
      });
      const saveData = (await saveRes.json()) as {
        error?: string;
        config?: UserDataStorageConfig;
        vaultPreview?: UserDataVaultPreview;
        envelope?: EncryptedCloudVaultEnvelope;
      };
      if (!saveRes.ok || !saveData.config) {
        setUserStorageError(
          saveData.error || 'Google-Cloud-Anmeldung konnte nicht gespeichert werden.'
        );
        return;
      }

      setUserStorageConfig(saveData.config);
      if (saveData.vaultPreview) setVaultPreview(saveData.vaultPreview);
      setStorageModeDraft('cloud');
      setCloudProviderDraft('google_drive');

      if (saveData.envelope) {
        if (existing) {
          setPendingDriveOverwrite({
            existingFile: existing,
            envelope: saveData.envelope,
            activateCloudMode: true,
          });
          setUserStorageNotice(
            `Google-Konto (${fbUser.email || fbUser.displayName}) angemeldet. Auf Google Drive existiert bereits „${existing.name}“ — bitte bestätige das Aktualisieren.`
          );
        } else {
          const uploaded = await uploadEnvelopeAndAcknowledge(
            accessToken,
            saveData.envelope,
            null,
            {
              email: fbUser.email || null,
              displayName: fbUser.displayName || null,
              photoURL: fbUser.photoURL || null,
            },
            true
          );
          setUserStorageNotice(
            `Google-Cloud angemeldet (${fbUser.email || fbUser.displayName}) und Nutzerdaten automatisch AES-256-GCM verschlüsselt als „${uploaded.name}“ gespeichert.`
          );
        }
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setUserStorageError('Google-Cloud-Anmeldung wurde abgebrochen.');
      } else {
        setUserStorageError(
          err instanceof Error ? err.message : 'Google-Cloud-Anmeldung fehlgeschlagen.'
        );
      }
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleAdminCloudGoogleDisconnect = async () => {
    setCloudAuthBusy(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      await signOutGoogleForDrive();
      setGoogleUser(null);
      setGoogleAccessToken(null);
      setCloudDriveFile(null);

      const res = await fetch('/api/nas/admin/user-storage/google-disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          config: UserDataStorageConfig;
          vaultPreview: UserDataVaultPreview;
        };
        setUserStorageConfig(data.config);
        setVaultPreview(data.vaultPreview);
      }
      setUserStorageNotice('Google-Cloud-Sitzung getrennt.');
    } catch {
      setUserStorageError('Trennung der Google-Cloud-Anmeldung fehlgeschlagen.');
    } finally {
      setCloudAuthBusy(false);
    }
  };

  const handleGoogleDriveEncryptedSync = async () => {
    if (!googleAccessToken) {
      setUserStorageError(
        'Bitte melde dich zuerst direkt hier über „Sign in with Google“ an, um verschlüsselt auf Google Drive zu synchronisieren.'
      );
      return;
    }
    setCloudSyncBusy(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      const envRes = await fetch('/api/nas/admin/user-storage/cloud-envelope', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const envData = (await envRes.json()) as {
        error?: string;
        envelope?: EncryptedCloudVaultEnvelope;
        vaultPreview?: UserDataVaultPreview;
      };
      if (!envRes.ok || !envData.envelope) {
        setUserStorageError(
          envData.error || 'Verschlüsselter Nutzerdaten-Tresor konnte nicht erzeugt werden.'
        );
        return;
      }
      if (envData.vaultPreview) setVaultPreview(envData.vaultPreview);

      const existing = await findEncryptedCloudVaultFile(googleAccessToken);
      setCloudDriveFile(existing);

      if (existing) {
        setPendingDriveOverwrite({
          existingFile: existing,
          envelope: envData.envelope,
          activateCloudMode: storageModeDraft === 'cloud',
        });
        return;
      }

      const uploaded = await uploadEnvelopeAndAcknowledge(
        googleAccessToken,
        envData.envelope,
        null,
        {
          email: googleUser?.email || userStorageConfig?.cloudAccountEmail || null,
          displayName: googleUser?.displayName || userStorageConfig?.cloudAccountName || null,
          photoURL: googleUser?.photoURL || userStorageConfig?.cloudAccountPhotoUrl || null,
        },
        storageModeDraft === 'cloud'
      );
      setUserStorageNotice(
        `Nutzerdaten automatisch mit AES-256-GCM verschlüsselt und als „${uploaded.name}“ auf Google Drive gespeichert.`
      );
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        clearInMemoryDriveToken();
        setGoogleAccessToken(null);
      }
      setUserStorageError(
        err instanceof Error ? err.message : 'Verschlüsselte Google-Drive-Synchronisation fehlgeschlagen.'
      );
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleConfirmPendingDriveOverwrite = async () => {
    if (!pendingDriveOverwrite || !googleAccessToken) {
      setPendingDriveOverwrite(null);
      return;
    }
    setCloudSyncBusy(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      const uploaded = await uploadEnvelopeAndAcknowledge(
        googleAccessToken,
        pendingDriveOverwrite.envelope,
        pendingDriveOverwrite.existingFile.id,
        {
          email: googleUser?.email || userStorageConfig?.cloudAccountEmail || null,
          displayName: googleUser?.displayName || userStorageConfig?.cloudAccountName || null,
          photoURL: googleUser?.photoURL || userStorageConfig?.cloudAccountPhotoUrl || null,
        },
        pendingDriveOverwrite.activateCloudMode
      );
      setPendingDriveOverwrite(null);
      setUserStorageNotice(
        `Verschlüsselter Cloud-Tresor „${uploaded.name}“ (AES-256-GCM) auf Google Drive erfolgreich aktualisiert.`
      );
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        clearInMemoryDriveToken();
        setGoogleAccessToken(null);
      }
      setUserStorageError(
        err instanceof Error ? err.message : 'Aktualisierung auf Google Drive fehlgeschlagen.'
      );
    } finally {
      setCloudSyncBusy(false);
    }
  };

  const handleVerifyGoogleDriveEncryption = async () => {
    const fileId = cloudDriveFile?.id || userStorageConfig?.cloudRemoteFileId;
    if (!googleAccessToken || !fileId) {
      setUserStorageError(
        'Bitte melde dich mit Google an und speichere zuerst einen verschlüsselten Cloud-Tresor.'
      );
      return;
    }
    setCloudVerifyBusy(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      const downloaded = await downloadEncryptedCloudVaultFile(googleAccessToken, fileId);
      const verifyRes = await fetch('/api/nas/admin/user-storage/verify-envelope', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ envelope: downloaded }),
      });
      const verifyData = (await verifyRes.json()) as {
        error?: string;
        verified?: boolean;
        algorithm?: string;
        payloadSha256?: string;
        summary?: UserDataVaultPreview['summary'];
      };
      if (!verifyRes.ok || !verifyData.verified) {
        setUserStorageError(
          verifyData.error || 'Prüfung der Cloud-Verschlüsselung ist fehlgeschlagen.'
        );
        return;
      }
      setUserStorageNotice(
        `Integrität bestätigt: Cloud-Datei ist mit ${verifyData.algorithm} verschlüsselt und fehlerfrei entschlüsselbar (${verifyData.summary?.usersCount ?? 0} Profile · SHA-256 ${verifyData.payloadSha256?.slice(0, 12)}…).`
      );
    } catch (err) {
      if (err instanceof GoogleDriveAuthExpiredError) {
        clearInMemoryDriveToken();
        setGoogleAccessToken(null);
      }
      setUserStorageError(
        err instanceof Error ? err.message : 'Cloud-Tresor konnte nicht geprüft werden.'
      );
    } finally {
      setCloudVerifyBusy(false);
    }
  };

  const handleSaveUserStorage = async () => {
    setSavingUserStorage(true);
    setUserStorageError(null);
    setUserStorageNotice(null);
    try {
      const payload: Record<string, unknown> = {
        mode: storageModeDraft,
        cloudProvider: cloudProviderDraft,
      };
      if (cloudProviderDraft === 'google_drive') {
        payload.cloudAccountEmail =
          googleUser?.email ?? userStorageConfig?.cloudAccountEmail ?? null;
        payload.cloudAccountName =
          googleUser?.displayName ?? userStorageConfig?.cloudAccountName ?? null;
        payload.cloudAccountPhotoUrl =
          googleUser?.photoURL ?? userStorageConfig?.cloudAccountPhotoUrl ?? null;
        payload.cloudRemoteFileId =
          cloudDriveFile?.id ?? userStorageConfig?.cloudRemoteFileId ?? null;
      } else {
        payload.webdavUrl = webdavUrlDraft.trim();
        payload.webdavUsername = webdavUsernameDraft.trim();
        payload.webdavRemotePath = webdavRemotePathDraft.trim() || '/marcente-userdata-vault.enc.json';
        if (webdavSecretDraft.length > 0) {
          payload.webdavSecret = webdavSecretDraft;
        }
      }

      const res = await fetch('/api/nas/admin/user-storage', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        error?: string;
        config?: UserDataStorageConfig;
        vaultPreview?: UserDataVaultPreview;
        envelope?: EncryptedCloudVaultEnvelope;
      };
      if (!res.ok || !data.config) {
        setUserStorageError(
          data.error || 'Einstellungen zur Nutzerdatenspeicherung konnten nicht gespeichert werden.'
        );
        return;
      }

      setUserStorageConfig(data.config);
      if (data.vaultPreview) setVaultPreview(data.vaultPreview);
      setWebdavSecretDraft('');

      if (storageModeDraft === 'nas') {
        setUserStorageNotice(
          'Nutzerdatenspeicherung auf „NAS (Lokal)“ umgestellt und auf dem NAS gespeichert.'
        );
        return;
      }

      if (cloudProviderDraft === 'webdav') {
        if (data.config.lastSyncStatus === 'synced') {
          setUserStorageNotice(
            'Cloud-Speicherung (WebDAV / Nextcloud) aktiviert: Alle Nutzerdaten wurden automatisch mit AES-256-GCM verschlüsselt und in die Cloud übertragen.'
          );
        } else {
          setUserStorageError(
            `Cloud-Modus gespeichert, aber WebDAV-Übertragung meldete: ${data.config.lastSyncError || 'Verbindungsfehler'}`
          );
        }
        return;
      }

      if (data.envelope && googleAccessToken) {
        const existing = await findEncryptedCloudVaultFile(googleAccessToken);
        setCloudDriveFile(existing);
        if (existing) {
          setPendingDriveOverwrite({
            existingFile: existing,
            envelope: data.envelope,
            activateCloudMode: true,
          });
        } else {
          const uploaded = await uploadEnvelopeAndAcknowledge(
            googleAccessToken,
            data.envelope,
            null,
            {
              email: googleUser?.email || data.config.cloudAccountEmail,
              displayName: googleUser?.displayName || data.config.cloudAccountName,
              photoURL: googleUser?.photoURL || data.config.cloudAccountPhotoUrl,
            },
            true
          );
          setUserStorageNotice(
            `Cloud-Speicherung aktiviert: Nutzerdaten automatisch mit AES-256-GCM verschlüsselt und als „${uploaded.name}“ auf Google Drive gespeichert.`
          );
        }
      } else {
        setUserStorageNotice(
          'Cloud-Speicherung (AES-256-GCM) aktiviert. Klicke auf „Jetzt verschlüsselt synchronisieren“, falls die Google-Sitzung neu bestätigt werden muss.'
        );
      }
    } catch {
      setUserStorageError('Verbindung zum Server beim Speichern der Speicher-Einstellungen fehlgeschlagen.');
    } finally {
      setSavingUserStorage(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Übersichtskarten */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-[#121722] border border-slate-800/80 rounded-2xl p-5">
          <p className="text-xs text-slate-400">Profile auf dem NAS</p>
          <p className="font-display text-2xl font-bold text-white mt-1 tabular-nums">
            {profiles.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Nur für Administratoren sichtbar
          </p>
        </div>
        <div className="bg-[#121722] border border-slate-800/80 rounded-2xl p-5">
          <p className="text-xs text-slate-400">Aktive Administratoren</p>
          <p className="font-display text-2xl font-bold text-amber-400 mt-1 tabular-nums">
            {adminCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Mindestens 1 Admin bleibt immer geschützt
          </p>
        </div>
        <div className="bg-[#121722] border border-slate-800/80 rounded-2xl p-5">
          <p className="text-xs text-slate-400">Profile mit Jugendschutz (&lt; FSK 18)</p>
          <p className="font-display text-2xl font-bold text-sky-300 mt-1 tabular-nums">
            {protectedCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Inhalte werden automatisch nach FSK gefiltert
          </p>
        </div>
      </section>

      {/* Profilverwaltung, Admin-Rechte & Altersfreigabe */}
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                Profilverwaltung, Admin-Rechte &amp; Altersfreigabe (FSK)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Lege neue Konten an, setze FSK-Grenzen (z. B. Kinderprofil bis FSK 12) oder übertrage
                Admin-Rechte.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadProfiles()}
              disabled={loading}
              title="Profile neu laden"
              className="p-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition-colors shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreateProfile((prev) => !prev);
                setAdminError(null);
              }}
              className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {showCreateProfile ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>{showCreateProfile ? 'Formular schließen' : 'Neues Profil anlegen'}</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {showCreateProfile && (
            <form
              onSubmit={(e) => void handleAdminCreateProfile(e)}
              className="p-4 rounded-xl bg-[#0B0E14] border border-amber-400/40 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Benutzername</label>
                  <input
                    type="text"
                    required
                    value={createUsername}
                    onChange={(e) => setCreateUsername(e.target.value)}
                    placeholder="z. B. kinderzimmer"
                    className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Anzeigename</label>
                  <input
                    type="text"
                    value={createDisplayName}
                    onChange={(e) => setCreateDisplayName(e.target.value)}
                    placeholder="z. B. Kinderprofil"
                    className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Passwort (mind. 4 Zeichen)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={createPassword}
                    onChange={(e) => setCreatePassword(e.target.value)}
                    placeholder="Passwort vergeben"
                    className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-300 mb-1">
                    Altersfreigabe (FSK-Limit)
                  </label>
                  <select
                    value={createFskLimit}
                    onChange={(e) => setCreateFskLimit(Number(e.target.value) as FskLevel)}
                    className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    {FSK_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {FSK_DESCRIPTIONS[lvl]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Kontotyp / Rolle</label>
                  <select
                    value={createRole}
                    onChange={(e) => setCreateRole(e.target.value as 'family' | 'admin')}
                    className="w-full px-3 py-2 bg-[#121722] border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="family">Familien- / Kinderprofil</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateProfile(false)}
                  className="px-3 py-2 rounded-lg bg-[#121722] border border-slate-800 text-xs text-slate-300 hover:text-white whitespace-nowrap"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={creatingProfile || !createUsername.trim() || createPassword.length < 4}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold whitespace-nowrap"
                >
                  {creatingProfile ? 'Lege an...' : 'Profil auf NAS speichern'}
                </button>
              </div>
            </form>
          )}

          {adminError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{adminError}</span>
            </div>
          )}

          {adminNotice && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{adminNotice}</span>
            </div>
          )}

          {loading && profiles.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
              <Users className="w-4 h-4 text-amber-400" />
              <span>Lade Profile vom NAS...</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70 border border-slate-800/80 rounded-xl bg-[#0B0E14] px-4">
              {profiles.map((p) => {
                const isCurrent = p.username === user.username;
                const isBusy = adminBusyUser === p.username;
                const pFsk = p.fskLimit ?? 18;
                const showingTransfer = transferTarget === p.username;
                const showingDelete = deleteTarget === p.username;

                return (
                  <div key={p.id} className="py-4 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {p.avatarUrl ? (
                          <img
                            src={p.avatarUrl}
                            alt={p.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                          />
                        ) : (
                          <span
                            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-950 font-display text-xs font-bold shrink-0"
                            style={{ backgroundColor: p.avatarColor || '#F59E0B' }}
                          >
                            {(p.displayName || p.username).slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {p.displayName}
                            {isCurrent && (
                              <span className="ml-2 text-[11px] font-medium text-amber-400">
                                · Aktiv
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate tabular-nums">
                            <span className="font-mono">@{p.username}</span> ·{' '}
                            <span
                              className={
                                p.role === 'admin'
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-slate-300'
                              }
                            >
                              {p.role === 'admin' ? 'Administrator' : 'Familien-Konto'}
                            </span>{' '}
                            ·{' '}
                            <span className={pFsk < 18 ? 'text-sky-300 font-medium' : ''}>
                              {pFsk >= 18
                                ? 'FSK 18 (Alle Inhalte)'
                                : `Kinder-/Jugendschutz: FSK 0 bis ${pFsk}`}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <label className="flex items-center gap-2 text-xs text-slate-300">
                          <span className="whitespace-nowrap text-slate-400">Freigabe:</span>
                          <select
                            aria-label={`Altersfreigabe für ${p.displayName}`}
                            disabled={isBusy}
                            value={pFsk}
                            onChange={(e) => {
                              const nextFsk = Number(e.target.value) as FskLevel;
                              void handleAdminUpdateProfile(
                                p.username,
                                { fskLimit: nextFsk },
                                `Altersfreigabe für ${p.displayName} auf ${
                                  nextFsk >= 18
                                    ? 'FSK 18 (Unbeschränkt)'
                                    : `FSK ${nextFsk} (Inhalte von FSK 0 bis ${nextFsk})`
                                } gesetzt.`
                              );
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#121722] border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                          >
                            {FSK_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl >= 18
                                  ? 'FSK 18 (Alle)'
                                  : lvl === 12
                                    ? 'Bis FSK 12 (Kinderprofil)'
                                    : `Bis FSK ${lvl} (0–${lvl})`}
                              </option>
                            ))}
                          </select>
                        </label>

                        {!isCurrent && p.role !== 'admin' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setTransferTarget((prev) =>
                                prev === p.username ? null : p.username
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-amber-400/50 text-xs font-medium text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Crown className="w-3.5 h-3.5" />
                            <span>Admin-Rechte übertragen</span>
                          </button>
                        )}

                        {!isCurrent && p.role === 'admin' && (
                          <button
                            type="button"
                            disabled={isBusy || adminCount <= 1}
                            onClick={() =>
                              void handleAdminUpdateProfile(
                                p.username,
                                { role: 'family' },
                                `Admin-Rechte für ${p.displayName} entzogen (Familien-Konto).`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#121722] hover:bg-slate-800 border border-slate-700 disabled:opacity-50 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
                          >
                            Admin entziehen
                          </button>
                        )}

                        {!isCurrent && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setDeleteTarget((prev) =>
                                prev === p.username ? null : p.username
                              )
                            }
                            title="Profil entfernen"
                            aria-label={`${p.displayName} entfernen`}
                            className="p-2 rounded-lg bg-[#121722] border border-slate-800 text-slate-400 hover:text-rose-300 hover:border-rose-800/70 transition-colors shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {showingTransfer && !isCurrent && (
                      <div className="p-3 rounded-lg bg-[#121722] border border-amber-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-200">
                          Wie sollen die Admin-Rechte an{' '}
                          <strong className="text-white">{p.displayName}</strong> übertragen werden?
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAdminUpdateProfile(
                                p.username,
                                { role: 'admin' },
                                `${p.displayName} hat zusätzlich Administrator-Rechte erhalten.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold whitespace-nowrap"
                          >
                            Zusätzlich zum Admin machen
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleAdminUpdateProfile(
                                p.username,
                                { transferExclusive: true },
                                `Admin-Rolle vollständig an ${p.displayName} übertragen.`
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-amber-400/60 text-amber-300 font-medium whitespace-nowrap"
                          >
                            Admin-Rolle komplett übergeben
                          </button>
                          <button
                            type="button"
                            onClick={() => setTransferTarget(null)}
                            className="px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-white whitespace-nowrap"
                          >
                            Abbrechen
                          </button>
                        </div>
                      </div>
                    )}

                    {showingDelete && !isCurrent && (
                      <div className="p-3 rounded-lg bg-rose-950/35 border border-rose-500/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-rose-100">
                          Profil <strong>{p.displayName}</strong> (@{p.username}) wirklich löschen?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(null)}
                            className="px-3 py-1.5 rounded-lg bg-[#121722] border border-slate-700 text-slate-300 hover:text-white whitespace-nowrap"
                          >
                            Abbrechen
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAdminDeleteProfile(p.username)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold whitespace-nowrap"
                          >
                            Ja, Profil löschen
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Unterstützte NAS-Anmeldewege für Benutzer & Registrierung */}
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white">
                Unterstützte NAS-Anmeldewege
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Lege fest, welche Anmeldeformen bei Benutzern (Profil → NAS-Einstellungen) und bei
                neuen Registrierungen angezeigt werden. Nur beim allerersten Benutzer werden immer
                alle Wege gezeigt.
              </p>
            </div>
          </div>

          <span className="text-xs font-medium text-amber-300 bg-amber-400/10 border border-amber-400/35 px-3 py-1 rounded-lg whitespace-nowrap tabular-nums">
            {draftAllowedProtocols.length} von {NAS_PROTOCOL_CATALOG.length} aktiv
          </span>
        </div>

        <div className="p-6 space-y-4">
          {loadingAuthMethods ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Lade NAS-Anmeldewege...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {NAS_PROTOCOL_CATALOG.map((proto) => {
                const enabled = draftAllowedProtocols.includes(proto.id);
                return (
                  <button
                    key={proto.id}
                    type="button"
                    disabled={savingAuthMethods}
                    onClick={() => handleToggleAllowedProtocol(proto.id)}
                    aria-pressed={enabled}
                    className={`p-3.5 rounded-xl border text-left transition-colors flex flex-col justify-between gap-2 ${
                      enabled
                        ? 'bg-amber-400/10 border-amber-400/70 text-white'
                        : 'bg-[#0B0E14] border-slate-800/80 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-white truncate">
                          {proto.label}
                        </p>
                        <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                          Standard-Port :{proto.defaultPort}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                          enabled
                            ? 'bg-amber-400 text-slate-950 border-amber-400'
                            : 'bg-slate-900 text-slate-400 border-slate-700'
                        }`}
                      >
                        {enabled ? 'Unterstützt' : 'Ausgeblendet'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">{proto.description}</p>
                  </button>
                );
              })}
            </div>
          )}

          {authMethodsError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{authMethodsError}</span>
            </div>
          )}

          {authMethodsNotice && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{authMethodsNotice}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-400">
              {authMethodsDirty
                ? 'Ungespeicherte Änderungen an den unterstützten Anmeldewegen.'
                : 'Aktuelle Freigaben sind auf dem NAS aktiv.'}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={
                  savingAuthMethods ||
                  draftAllowedProtocols.length === NAS_PROTOCOL_CATALOG.length
                }
                onClick={() => {
                  const all = [...ALL_NAS_PROTOCOLS];
                  setDraftAllowedProtocols(all);
                  void handleSaveAllowedAuthMethods(all);
                }}
                className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
              >
                Alle aktivieren
              </button>
              <button
                type="button"
                disabled={savingAuthMethods || !authMethodsDirty}
                onClick={() => void handleSaveAllowedAuthMethods()}
                className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingAuthMethods ? 'Speichere...' : 'Anmeldewege speichern'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Nutzerdatenspeicherung: NAS vs. automatisch verschlüsselte Cloud + integrierte Cloud-Anmeldung */}
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display text-base font-semibold text-white">
                Nutzerdatenspeicherung
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Lege fest, ob die Nutzerdaten aller Benutzer (Profile, Einstellungen, Merklisten,
                Verlauf &amp; Favoriten) lokal auf dem NAS oder automatisch AES-256-GCM-verschlüsselt
                in einer Cloud gespeichert werden.
              </p>
            </div>
          </div>

          <span
            className={`text-xs font-semibold px-3 py-1 rounded-lg border whitespace-nowrap flex items-center gap-1.5 ${
              (userStorageConfig?.mode ?? storageModeDraft) === 'cloud'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-amber-400/10 border-amber-400/35 text-amber-300'
            }`}
          >
            {(userStorageConfig?.mode ?? storageModeDraft) === 'cloud' ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Cloud · Automatisch verschlüsselt</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5" />
                <span>NAS (Standard · Lokal)</span>
              </>
            )}
          </span>
        </div>

        <div className="p-6 space-y-5">
          {loadingUserStorage && !userStorageConfig ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Lade Einstellungen zur Nutzerdatenspeicherung...
            </div>
          ) : (
            <>
              {/* Speicherziel-Auswahl: NAS vs Cloud */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setStorageModeDraft('nas');
                    setUserStorageError(null);
                    setUserStorageNotice(null);
                  }}
                  aria-pressed={storageModeDraft === 'nas'}
                  className={`p-4 rounded-xl border text-left transition-colors space-y-2 ${
                    storageModeDraft === 'nas'
                      ? 'bg-amber-400/10 border-amber-400 text-white'
                      : 'bg-[#0B0E14] border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <HardDrive className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-sm font-semibold text-white">
                        Auf dem NAS speichern (Standard)
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        storageModeDraft === 'nas'
                          ? 'bg-amber-400 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-400 border-slate-700'
                      }`}
                    >
                      {storageModeDraft === 'nas' ? 'Standard · Aktiv' : 'Standard'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Alle Benutzerkonten, Design-Einstellungen, Merklisten, Favoriten und
                    Wiedergabeverläufe bleiben ausschließlich im zentralen NAS-Verzeichnis.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStorageModeDraft('cloud');
                    setUserStorageError(null);
                    setUserStorageNotice(null);
                  }}
                  aria-pressed={storageModeDraft === 'cloud'}
                  className={`p-4 rounded-xl border text-left transition-colors space-y-2 ${
                    storageModeDraft === 'cloud'
                      ? 'bg-emerald-500/10 border-emerald-400 text-white'
                      : 'bg-[#0B0E14] border-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="text-sm font-semibold text-white">
                        In einer Cloud speichern
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border flex items-center gap-1 ${
                        storageModeDraft === 'cloud'
                          ? 'bg-emerald-400 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-400 border-slate-700'
                      }`}
                    >
                      <Lock className="w-3 h-3" />
                      <span>AES-256-GCM</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Nutzerdaten werden automatisch serverseitig mit AES-256-GCM verschlüsselt,
                    bevor sie in der verbundenen Cloud gespeichert werden. Keine Klartextdaten in der
                    Cloud.
                  </p>
                </button>
              </div>

              {/* Automatische Verschlüsselung & Integrierte Cloud-Anmeldung */}
              {storageModeDraft === 'cloud' && (
                <div className="p-4 sm:p-5 rounded-xl bg-[#0B0E14] border border-emerald-500/35 space-y-4">
                  {/* Automatischer Verschlüsselungs-Status */}
                  <div className="p-3.5 rounded-lg bg-emerald-950/30 border border-emerald-800/50 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-emerald-200">
                          Automatische Cloud-Verschlüsselung aktiv (AES-256-GCM + scrypt)
                        </p>
                        <p className="text-[11px] text-emerald-300/80 mt-0.5">
                          Jede Änderung an Nutzerdaten wird automatisch mit Authentifizierungstag
                          und SHA-256-Prüfsumme verschlüsselt. Ein manuelles Passwort für die
                          Verschlüsselung ist nicht nötig.
                        </p>
                      </div>
                    </div>
                    {userStorageConfig?.keyFingerprint && (
                      <span className="text-[11px] font-mono text-emerald-200 bg-[#0B0E14] border border-emerald-700/60 px-2.5 py-1 rounded-md whitespace-nowrap">
                        Key-ID: {userStorageConfig.keyFingerprint}
                      </span>
                    )}
                  </div>

                  {/* Cloud-Anbieter & Integrierte Anmeldung */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white">
                        Anmeldung für die Cloud
                      </p>
                      <div className="inline-flex rounded-lg bg-[#121722] border border-slate-800 p-1">
                        <button
                          type="button"
                          onClick={() => setCloudProviderDraft('google_drive')}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                            cloudProviderDraft === 'google_drive'
                              ? 'bg-amber-400 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Google Drive (Cloud)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCloudProviderDraft('webdav')}
                          className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                            cloudProviderDraft === 'webdav'
                              ? 'bg-amber-400 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          Nextcloud / WebDAV-Cloud
                        </button>
                      </div>
                    </div>

                    {cloudProviderDraft === 'google_drive' ? (
                      <div className="space-y-3">
                        {!googleAccessToken ? (
                          <div className="p-4 rounded-xl bg-[#121722] border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs font-semibold text-white">
                                {userStorageConfig?.cloudAccountEmail
                                  ? `Google-Konto hinterlegt (${userStorageConfig.cloudAccountEmail}) — Anmeldung für aktuellen Upload bestätigen`
                                  : 'Mit Google-Konto für verschlüsselte Cloud-Speicherung anmelden'}
                              </p>
                              <p className="text-[11px] text-slate-400">
                                Nach der Anmeldung werden alle Nutzerdaten automatisch als
                                verschlüsselte Datei ({CLOUD_VAULT_FILE_NAME}) auf Google Drive
                                gespeichert.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => void handleAdminCloudGoogleSignIn()}
                              disabled={cloudAuthBusy}
                              className="px-4 py-2.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-60 border border-slate-300 text-slate-900 text-xs font-semibold flex items-center gap-2.5 shadow-sm transition-colors whitespace-nowrap shrink-0"
                            >
                              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  fill="#4285F4"
                                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                                />
                                <path
                                  fill="#34A853"
                                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                                />
                                <path
                                  fill="#FBBC05"
                                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                                />
                                <path
                                  fill="#EA4335"
                                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                                />
                              </svg>
                              <span>
                                {cloudAuthBusy ? 'Verbinde Cloud...' : 'Sign in with Google'}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <div className="p-4 rounded-xl bg-[#121722] border border-emerald-500/40 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {googleUser?.photoURL ? (
                                  <img
                                    src={googleUser.photoURL}
                                    alt={googleUser.displayName || 'Google Cloud'}
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                                  />
                                ) : (
                                  <span className="w-9 h-9 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
                                    <Cloud className="w-4 h-4" />
                                  </span>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-white truncate">
                                    {googleUser?.displayName || 'Google Drive Cloud verbunden'}
                                  </p>
                                  <p className="text-[11px] text-emerald-300 truncate">
                                    {googleUser?.email || userStorageConfig?.cloudAccountEmail} ·
                                    Cloud-Anmeldung aktiv
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {cloudDriveFile?.webViewLink && (
                                  <a
                                    href={cloudDriveFile.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                  >
                                    <span>In Drive öffnen</span>
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleAdminCloudGoogleDisconnect()}
                                  disabled={cloudAuthBusy || cloudSyncBusy}
                                  className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <LogOut className="w-3.5 h-3.5" />
                                  <span>Abmelden</span>
                                </button>
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
                              <div className="text-[11px] text-slate-400">
                                {cloudDriveFile ? (
                                  <span>
                                    Verschlüsselte Datei auf Drive:{' '}
                                    <strong className="text-slate-200">{cloudDriveFile.name}</strong>
                                    {cloudDriveFile.modifiedTime
                                      ? ` · Stand ${new Date(
                                          cloudDriveFile.modifiedTime
                                        ).toLocaleString('de-DE')}`
                                      : ''}
                                  </span>
                                ) : (
                                  <span>
                                    Zieldatei auf Google Drive:{' '}
                                    <span className="font-mono text-slate-300">
                                      {CLOUD_VAULT_FILE_NAME}
                                    </span>
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {(cloudDriveFile?.id || userStorageConfig?.cloudRemoteFileId) && (
                                  <button
                                    type="button"
                                    disabled={cloudVerifyBusy || cloudSyncBusy}
                                    onClick={() => void handleVerifyGoogleDriveEncryption()}
                                    className="px-3 py-1.5 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-emerald-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                  >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>
                                      {cloudVerifyBusy
                                        ? 'Prüfe Verschlüsselung...'
                                        : 'Verschlüsselung prüfen'}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={cloudSyncBusy || cloudVerifyBusy}
                                  onClick={() => void handleGoogleDriveEncryptedSync()}
                                  className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                                >
                                  <CloudUpload className="w-3.5 h-3.5" />
                                  <span>
                                    {cloudSyncBusy
                                      ? 'Verschlüssele & lade hoch...'
                                      : 'Jetzt verschlüsselt in Cloud speichern'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-[#121722] border border-slate-800/80 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Cloud-Server-URL (Nextcloud / WebDAV)
                            </label>
                            <input
                              type="url"
                              value={webdavUrlDraft}
                              onChange={(e) => setWebdavUrlDraft(e.target.value)}
                              placeholder="https://cloud.beispiel.de/remote.php/dav/files/admin"
                              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Cloud-Zieldateipfad (verschlüsselt)
                            </label>
                            <input
                              type="text"
                              value={webdavRemotePathDraft}
                              onChange={(e) => setWebdavRemotePathDraft(e.target.value)}
                              placeholder="/marcente-userdata-vault.enc.json"
                              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Cloud-Benutzername
                            </label>
                            <input
                              type="text"
                              value={webdavUsernameDraft}
                              onChange={(e) => setWebdavUsernameDraft(e.target.value)}
                              placeholder="Cloud-Benutzername"
                              className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-300 mb-1">
                              Cloud-Passwort / App-Token
                              {userStorageConfig?.hasWebdavSecret && !webdavSecretDraft && (
                                <span className="ml-1.5 text-emerald-400">(gespeichert)</span>
                              )}
                            </label>
                            <div className="relative">
                              <input
                                type={showWebdavSecret ? 'text' : 'password'}
                                value={webdavSecretDraft}
                                onChange={(e) => setWebdavSecretDraft(e.target.value)}
                                placeholder={
                                  userStorageConfig?.hasWebdavSecret
                                    ? 'Gespeichert · zum Ändern neu eingeben'
                                    : 'Passwort oder App-Passwort eingeben'
                                }
                                className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                              />
                              <button
                                type="button"
                                onClick={() => setShowWebdavSecret((prev) => !prev)}
                                aria-label={
                                  showWebdavSecret ? 'Passwort verbergen' : 'Passwort anzeigen'
                                }
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                              >
                                {showWebdavSecret ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Die Cloud-Zugangsdaten werden selbst mit AES-256-GCM geschützt hinterlegt.
                          Bei jeder Nutzerdaten-Änderung lädt der Server automatisch den neu
                          verschlüsselten Tresor auf diesen WebDAV-Endpunkt hoch.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Kompakte Übersicht des automatischen AES-256-GCM-Tresors */}
              {vaultPreview && (
                <div className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] text-slate-400">Erfasste Nutzerkonten</p>
                    <p className="font-mono font-semibold text-white tabular-nums mt-0.5">
                      {vaultPreview.summary.usersCount} Profile · {vaultPreview.summary.historyEntriesCount}{' '}
                      Verläufe
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Verschlüsselter Tresor</p>
                    <p className="font-mono font-semibold text-emerald-300 tabular-nums mt-0.5">
                      {formatVaultBytes(vaultPreview.ciphertextBytes)} (AES-256-GCM)
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Prüfsumme (SHA-256)</p>
                    <p className="font-mono text-slate-300 truncate mt-0.5">
                      {vaultPreview.payloadSha256.slice(0, 16)}…
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-400">Letzter Cloud-Sync</p>
                    <p className="font-mono text-slate-300 truncate mt-0.5">
                      {userStorageConfig?.lastEncryptedSyncAt
                        ? new Date(userStorageConfig.lastEncryptedSyncAt).toLocaleString('de-DE')
                        : 'Noch nicht synchronisiert'}
                    </p>
                  </div>
                </div>
              )}

              {userStorageError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-950/60 border border-rose-800/80 text-xs text-rose-200 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{userStorageError}</span>
                </div>
              )}

              {userStorageNotice && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{userStorageNotice}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-400">
                  {storageModeDraft === 'cloud'
                    ? 'Im Cloud-Modus erfolgt die AES-256-GCM-Verschlüsselung vollautomatisch.'
                    : 'Aktueller Speicherort: Lokaler NAS-Tresor.'}
                </span>

                <button
                  type="button"
                  disabled={savingUserStorage || cloudAuthBusy || cloudSyncBusy}
                  onClick={() => void handleSaveUserStorage()}
                  className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ml-auto"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {savingUserStorage
                      ? 'Speichere...'
                      : storageModeDraft === 'cloud'
                        ? 'Cloud-Speicherung (verschlüsselt) speichern'
                        : 'NAS-Speicherung speichern'}
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Neue Inhalte auf dem NAS hinzufügen (Enten-Assistent benachrichtigt alle Benutzer) */}
      <section className="bg-[#121722] border border-slate-800/80 rounded-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-800/80 flex items-center gap-3.5">
          <span className="w-10 h-10 rounded-xl bg-[#0B0E14] border border-slate-800 text-amber-400 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-base font-semibold text-white">
              Neue Inhalte zum NAS hinzufügen
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Füge Filme, Serien, Bilder, Musik, Videos oder sonstige Dateien hinzu — der Enten-Assistent schreibt automatisch allen Benutzern eine nach Kategorien aufgelistete Benachrichtigung.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Titel / Dateiname
              </label>
              <input
                type="text"
                value={nasItemTitle}
                onChange={(e) => setNasItemTitle(e.target.value)}
                placeholder="z.B. Polarlichter 2026"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Kategorie
              </label>
              <select
                value={nasItemKind}
                onChange={(e) => setNasItemKind(e.target.value as MediaKind)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="movie">Filme</option>
                <option value="series">Serien</option>
                <option value="image">Bilder</option>
                <option value="music">Musik</option>
                <option value="video">Video</option>
                <option value="other">Sonstiges</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Genre / Thema
              </label>
              <input
                type="text"
                value={nasItemGenre}
                onChange={(e) => setNasItemGenre(e.target.value)}
                placeholder="z.B. Sci-Fi, Synthwave"
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                FSK-Freigabe
              </label>
              <select
                value={nasItemFsk}
                onChange={(e) => setNasItemFsk(Number(e.target.value) as FskLevel)}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0E14] border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {FSK_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    FSK {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const cleaned = nasItemTitle.trim();
                if (!cleaned) {
                  setNasAddError('Bitte gib einen Titel ein.');
                  return;
                }
                setNasAddError(null);
                setNasAddNotice(null);
                setStagedNasItems((prev) => [
                  ...prev,
                  {
                    title: cleaned,
                    kind: nasItemKind,
                    genre: nasItemGenre.trim(),
                    fsk: nasItemFsk,
                  },
                ]);
                setNasItemTitle('');
                setNasItemGenre('');
              }}
              className="px-3.5 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>Zur Liste hinzufügen</span>
            </button>

            <button
              type="button"
              disabled={addingNasItems}
              onClick={async () => {
                const payloadItems = [...stagedNasItems];
                if (nasItemTitle.trim()) {
                  payloadItems.push({
                    title: nasItemTitle.trim(),
                    kind: nasItemKind,
                    genre: nasItemGenre.trim(),
                    fsk: nasItemFsk,
                  });
                }
                if (payloadItems.length === 0) {
                  setNasAddError('Bitte mindestens einen neuen Inhalt angeben.');
                  return;
                }
                setAddingNasItems(true);
                setNasAddError(null);
                setNasAddNotice(null);
                try {
                  const res = await fetch('/api/nas/library/items', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ items: payloadItems }),
                  });
                  const data = (await res.json()) as {
                    error?: string;
                    addedItems?: Array<{ title: string }>;
                    notifiedUsers?: number;
                  };
                  if (!res.ok) {
                    setNasAddError(
                      data.error || 'Inhalte konnten nicht zum NAS hinzugefügt werden.'
                    );
                    return;
                  }
                  setStagedNasItems([]);
                  setNasItemTitle('');
                  setNasItemGenre('');
                  setNasAddNotice(
                    `${data.addedItems?.length ?? payloadItems.length} neue(r) Inhalt(e) auf dem NAS gespeichert. Der Enten-Assistent hat ${data.notifiedUsers ?? 0} Benutzer benachrichtigt.`
                  );
                  onNasItemsAdded?.();
                } catch {
                  setNasAddError('Verbindung zum NAS beim Hinzufügen fehlgeschlagen.');
                } finally {
                  setAddingNasItems(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>
                {addingNasItems
                  ? 'Speichere auf NAS...'
                  : 'Auf NAS speichern & alle benachrichtigen'}
              </span>
            </button>
          </div>

          {stagedNasItems.length > 0 && (
            <div className="p-3 rounded-xl bg-[#0B0E14] border border-slate-800 space-y-2">
              <p className="text-[11px] font-medium text-slate-400">
                Vorgemerkte Inhalte ({stagedNasItems.length}):
              </p>
              <div className="flex flex-wrap gap-2">
                {stagedNasItems.map((entry, idx) => (
                  <div
                    key={`${entry.title}-${idx}`}
                    className="px-2.5 py-1 rounded-lg bg-[#121722] border border-slate-800 text-xs text-slate-200 flex items-center gap-2"
                  >
                    <span>
                      {entry.title} ·{' '}
                      {{
                        movie: 'Filme',
                        series: 'Serien',
                        image: 'Bilder',
                        music: 'Musik',
                        video: 'Video',
                        other: 'Sonstiges',
                      }[entry.kind]}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setStagedNasItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`${entry.title} entfernen`}
                      className="text-slate-400 hover:text-rose-300"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {nasAddError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-950/50 border border-red-800/70 text-xs text-red-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{nasAddError}</span>
            </div>
          )}

          {nasAddNotice && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{nasAddNotice}</span>
            </div>
          )}
        </div>
      </section>

      {/* Bestätigungsdialog vor Überschreiben des vorhandenen verschlüsselten Cloud-Tresors auf Google Drive */}
      {pendingDriveOverwrite && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-vault-overwrite-title"
          onClick={() => {
            if (!cloudSyncBusy) setPendingDriveOverwrite(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[#121722] border border-slate-700/80 rounded-2xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h4
                  id="cloud-vault-overwrite-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Verschlüsselten Cloud-Tresor aktualisieren?
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Auf Google Drive existiert bereits die verschlüsselte Datei{' '}
                  <strong className="text-slate-200">{pendingDriveOverwrite.existingFile.name}</strong>
                  {pendingDriveOverwrite.existingFile.modifiedTime
                    ? ` (Stand ${new Date(
                        pendingDriveOverwrite.existingFile.modifiedTime
                      ).toLocaleString('de-DE')})`
                    : ''}
                  . Möchtest du sie durch die neu mit AES-256-GCM verschlüsselten Nutzerdaten
                  ersetzen?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => setPendingDriveOverwrite(null)}
                className="px-4 py-2 rounded-lg bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors"
              >
                Abbrechen
              </button>
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => void handleConfirmPendingDriveOverwrite()}
                className="px-4 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors"
              >
                {cloudSyncBusy ? 'Aktualisiere...' : 'Verschlüsselt aktualisieren'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
