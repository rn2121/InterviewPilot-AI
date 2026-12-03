import { useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  KeyRound,
  Laptop,
  Moon,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EXPERIENCE_BANDS, INTERVIEW_LANGUAGES } from '@/data/mockInterviewData';
import { ApiClientError, isBackendApiEnabled, tokenStorage } from '@/services/apiClient';
import { platformService } from '@/services/platformService';
import { useAppStore } from '@/store/appStore';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/toastStore';
import type { ExperienceBand, ExperienceProfile, ProgrammingLanguage } from '@/types';
import { formatDateShort } from '@/utils/format';

const PROFILE_TYPES: ExperienceProfile[] = [
  'College Student',
  'Fresher',
  'Working Professional',
  'Experienced Engineer',
];

export default function SettingsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const logout = useAuthStore((s) => s.logout);

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const notificationSettings = useAppStore((s) => s.notificationSettings);
  const updateNotificationSettings = useAppStore((s) => s.updateNotificationSettings);
  const resetDemoProgress = useAppStore((s) => s.resetDemoProgress);
  const { toast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [collegeOrCompany, setCollegeOrCompany] = useState(user?.collegeOrCompany ?? '');
  const [targetRole, setTargetRole] = useState(user?.targetRole ?? '');
  const [profileType, setProfileType] = useState<ExperienceProfile>(
    user?.profileType ?? 'Working Professional'
  );
  const [experienceBand, setExperienceBand] = useState<ExperienceBand>(
    user?.experienceBand ?? '2–4 years'
  );
  const [designation, setDesignation] = useState(user?.designation ?? '');
  const [preferredLanguage, setPreferredLanguage] = useState<ProgrammingLanguage>(
    user?.preferredLanguage ?? 'Java'
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(String(user?.dailyGoalMinutes ?? 60));
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Avatar upload state
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Active sessions state
  const [sessions, setSessions] = useState<
    Array<{
      id: string;
      userAgent: string;
      ipAddress: string;
      revoked: boolean;
      lastActiveAt: string;
      expiresAt: string;
      createdAt: string;
    }>
  >([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const hasLiveBackend = isBackendApiEnabled() && Boolean(tokenStorage.get());

  const loadSessions = async () => {
    if (!hasLiveBackend) return;
    setLoadingSessions(true);
    try {
      const list = await platformService.listUserSessions();
      setSessions(Array.isArray(list) ? list : []);
    } catch {
      // ignore if offline
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, [hasLiveBackend]);

  const handleAvatarUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      toast({
        tone: 'error',
        title: 'Invalid image format',
        description: 'Please upload a PNG, JPEG, or WebP image (max 5 MB).',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({
        tone: 'error',
        title: 'File too large',
        description: 'Avatar images must be 5 MB or smaller.',
      });
      return;
    }
    if (!hasLiveBackend) {
      toast({
        tone: 'warning',
        title: 'Backend required',
        description: 'Sign in with the live backend to persist avatar uploads.',
      });
      return;
    }
    setUploadingAvatar(true);
    try {
      const updated = await platformService.uploadAvatar(file);
      const avatarUrl = typeof updated.avatarUrl === 'string' ? updated.avatarUrl : undefined;
      if (avatarUrl) {
        updateProfile({ avatarUrl });
      }
      toast({
        tone: 'success',
        title: 'Avatar updated',
        description: 'Your profile image has been uploaded and saved.',
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Avatar upload failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to upload avatar right now.',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast({
        tone: 'error',
        title: 'Weak password',
        description: 'New password must be at least 8 characters long.',
      });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      toast({
        tone: 'error',
        title: 'Passwords do not match',
        description: 'Confirm password must match the new password.',
      });
      return;
    }
    if (!hasLiveBackend) {
      toast({
        tone: 'warning',
        title: 'Backend required',
        description: 'Password changes require an active backend session.',
      });
      return;
    }
    setChangingPassword(true);
    try {
      await platformService.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast({
        tone: 'success',
        title: 'Password updated',
        description: 'Your password has been changed and all previous sessions were revoked. Please sign in again.',
      });
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Password update failed',
        description: err instanceof ApiClientError ? err.message : 'Please verify your current password.',
      });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await platformService.revokeUserSession(sessionId);
      setSessions((prev) => prev.map((s) => (s.id === sessionId ? { ...s, revoked: true } : s)));
      toast({ tone: 'success', title: 'Session revoked' });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not revoke session',
        description: err instanceof ApiClientError ? err.message : 'Try again later.',
      });
    }
  };

  const handleRevokeOtherSessions = async () => {
    try {
      const res = await platformService.revokeOtherSessions();
      await loadSessions();
      toast({
        tone: 'success',
        title: 'Other sessions signed out',
        description: `${res.revokedCount} session(s) revoked.`,
      });
    } catch (err) {
      toast({
        tone: 'error',
        title: 'Could not revoke sessions',
        description: err instanceof ApiClientError ? err.message : 'Try again later.',
      });
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile({
      fullName: fullName.trim() || user?.fullName || 'User',
      email: email.trim() || user?.email || '',
      collegeOrCompany,
      targetRole,
      profileType,
      experienceBand,
      designation,
      preferredLanguage,
      dailyGoalMinutes: Math.max(15, Number(dailyGoalMinutes) || 60),
    });
    toast({
      tone: 'success',
      title: 'Settings saved',
      description: 'Your personalized dashboard and preferences have been updated.',
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Workspace Settings"
        description="Manage your profile, career experience calibration, study preferences, notifications, theme, and account controls."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Settings' }]}
      />

      <Tabs defaultValue="profile">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="profile">
            <User className="h-3.5 w-3.5" /> Profile
          </TabsTrigger>
          <TabsTrigger value="experience">
            <Briefcase className="h-3.5 w-3.5" /> Experience
          </TabsTrigger>
          <TabsTrigger value="preferences">
            <Sliders className="h-3.5 w-3.5" /> Preferences & Theme
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Bell className="h-3.5 w-3.5" /> Notifications
          </TabsTrigger>
          <TabsTrigger value="account">
            <Shield className="h-3.5 w-3.5" /> Account
          </TabsTrigger>
        </TabsList>

        {/* PROFILE */}
        <TabsContent value="profile">
          <Card>
            <CardHeader>
              <CardTitle>Profile Information</CardTitle>
              <CardDescription>Displayed on your workspace header and reports.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Avatar Upload */}
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/35 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  {user?.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="h-14 w-14 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/20 text-lg font-bold text-[#C4B5FD]">
                      {(user?.fullName || 'U').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <p className="text-sm font-semibold text-foreground">Profile Avatar</p>
                    <p className="text-xs text-muted-foreground">
                      PNG, JPEG, or WebP up to 5 MB. Stored via backend local or S3-compatible storage.
                    </p>
                  </div>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingAvatar ? 'Uploading...' : 'Upload Avatar'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploadingAvatar}
                    onChange={(e) => {
                      void handleAvatarUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="set-name">Full Name</Label>
                    <Input
                      id="set-name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-email">Email Address</Label>
                    <Input
                      id="set-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-org">College or Company</Label>
                    <Input
                      id="set-org"
                      value={collegeOrCompany}
                      onChange={(e) => setCollegeOrCompany(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="set-target">Target Role</Label>
                    <Input
                      id="set-target"
                      value={targetRole}
                      onChange={(e) => setTargetRole(e.target.value)}
                    />
                  </div>
                </div>
                <Button type="submit" variant="gradient">
                  <Save className="h-4 w-4" /> Save Profile
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* EXPERIENCE */}
        <TabsContent value="experience">
          <Card>
            <CardHeader>
              <CardTitle>Career Stage & Experience</CardTitle>
              <CardDescription>
                Dynamically personalizes your Dashboard roadmap, recommendations, and AI mock defaults.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div className="space-y-2">
                  <Label>Career Profile</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {PROFILE_TYPES.map((pt) => (
                      <Button
                        key={pt}
                        type="button"
                        variant={profileType === pt ? 'default' : 'outline'}
                        onClick={() => setProfileType(pt)}
                        className="justify-start"
                      >
                        {pt}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Experience Band</Label>
                  <div className="flex flex-wrap gap-2">
                    {EXPERIENCE_BANDS.map((band) => (
                      <Button
                        key={band}
                        type="button"
                        size="sm"
                        variant={experienceBand === band ? 'default' : 'outline'}
                        onClick={() => setExperienceBand(band)}
                      >
                        {band}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-designation">Current Designation / Year</Label>
                  <Input
                    id="set-designation"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>

                <Button type="submit" variant="gradient">
                  <Save className="h-4 w-4" /> Apply Experience Calibration
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* PREFERENCES & THEME */}
        <TabsContent value="preferences">
          <Card>
            <CardHeader>
              <CardTitle>Coding Preferences & Appearance</CardTitle>
              <CardDescription>
                Dark mode is the primary developer-focused theme for InterviewPilot AI.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <Label>Default Programming Language</Label>
                <div className="flex flex-wrap gap-2">
                  {INTERVIEW_LANGUAGES.map((lang) => (
                    <Button
                      key={lang}
                      type="button"
                      size="sm"
                      variant={preferredLanguage === lang ? 'subtle' : 'outline'}
                      onClick={() => setPreferredLanguage(lang)}
                    >
                      {lang}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="max-w-xs space-y-1.5">
                <Label htmlFor="set-goal">Daily Study Goal (Minutes)</Label>
                <Input
                  id="set-goal"
                  type="number"
                  min={15}
                  max={360}
                  value={dailyGoalMinutes}
                  onChange={(e) => setDailyGoalMinutes(e.target.value)}
                />
              </div>

              <div className="space-y-2 border-t border-border pt-5">
                <Label>Application Theme</Label>
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    variant={theme === 'dark' ? 'default' : 'outline'}
                    onClick={() => setTheme('dark')}
                  >
                    <Moon className="h-4 w-4" />
                    Dark Navy (Primary)
                  </Button>
                  <Button
                    type="button"
                    variant={theme === 'light' ? 'default' : 'outline'}
                    onClick={() => setTheme('light')}
                  >
                    <Sun className="h-4 w-4" />
                    Light Mode
                  </Button>
                </div>
              </div>

              <Button type="button" variant="gradient" onClick={handleSaveProfile}>
                <Save className="h-4 w-4" /> Save Preferences
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* NOTIFICATIONS */}
        <TabsContent value="notifications">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Choose which preparation reminders appear in your workspace.</CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {(
                [
                  {
                    key: 'dailyStreakReminders',
                    title: 'Daily Streak Reminders',
                    desc: 'Nudge before midnight if your daily study target is incomplete.',
                  },
                  {
                    key: 'interviewReportAlerts',
                    title: 'AI Interview Scorecard Alerts',
                    desc: 'Immediate notification when mock interview evaluations finish.',
                  },
                  {
                    key: 'newTestReleases',
                    title: 'New Mock Tests & Problem Drops',
                    desc: 'Stay informed when new Aptitude or DSA problem sets arrive.',
                  },
                  {
                    key: 'weeklyProgressDigest',
                    title: 'Weekly Readiness Digest',
                    desc: 'Summary of topic accuracy trends and roadmap progress.',
                  },
                ] as const
              ).map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-4 py-4">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={notificationSettings[item.key]}
                    onCheckedChange={(checked) => {
                      updateNotificationSettings({ [item.key]: checked });
                      toast({ title: 'Notification preference updated' });
                    }}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ACCOUNT & SECURITY */}
        <TabsContent value="account" className="space-y-5">
          {/* Change Password */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4 text-[#A78BFA]" />
                Change Password
              </CardTitle>
              <CardDescription>
                Updating your password immediately revokes all existing sessions across devices.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cur-pass">Current Password</Label>
                  <Input
                    id="cur-pass"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="new-pass">New Password</Label>
                  <Input
                    id="new-pass"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="conf-pass">Confirm New Password</Label>
                  <Input
                    id="conf-pass"
                    type="password"
                    minLength={8}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <Button type="submit" variant="gradient" disabled={changingPassword}>
                    <KeyRound className="h-4 w-4" />
                    {changingPassword ? 'Updating...' : 'Update Password'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Active Sessions */}
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Laptop className="h-4 w-4 text-[#22D3EE]" />
                  Active Sessions
                </CardTitle>
                <CardDescription>
                  Review signed-in devices and revoke sessions you no longer recognize.
                </CardDescription>
              </div>
              {hasLiveBackend && (
                <Button size="sm" variant="outline" onClick={() => void handleRevokeOtherSessions()}>
                  Sign Out Other Sessions
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {!hasLiveBackend ? (
                <p className="text-xs text-muted-foreground">
                  Session management requires an authenticated backend session.
                </p>
              ) : loadingSessions ? (
                <p className="text-xs text-muted-foreground">Loading active sessions...</p>
              ) : sessions.length === 0 ? (
                <p className="text-xs text-muted-foreground">No persisted sessions found.</p>
              ) : (
                sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-[#0F172A]/70 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-foreground">
                          {sess.userAgent || 'Unknown Device'}
                        </span>
                        <Badge variant={sess.revoked ? 'destructive' : 'success'}>
                          {sess.revoked ? 'Revoked' : 'Active'}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        IP: {sess.ipAddress || '—'} · Last active {formatDateShort(sess.lastActiveAt)}
                      </p>
                    </div>
                    {!sess.revoked && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-400 hover:text-rose-300"
                        onClick={() => void handleRevokeSession(sess.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Revoke
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Workspace & Session Controls */}
          <Card>
            <CardHeader>
              <CardTitle>Workspace Controls</CardTitle>
              <CardDescription>
                Manage your local browser cache or end your current authenticated session.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-3 rounded-xl border border-border bg-[#0F172A]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">Reset Local Cache</p>
                  <p className="text-xs text-muted-foreground">
                    Clear locally cached browser state. Persisted backend records remain safe in PostgreSQL.
                  </p>
                </div>
                <Button variant="outline" onClick={() => setResetConfirmOpen(true)}>
                  <RotateCcw className="h-4 w-4" /> Reset Local Cache
                </Button>
              </div>

              <div className="flex flex-col gap-3 rounded-xl border border-rose-500/25 bg-rose-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">Sign Out of Workspace</p>
                  <p className="text-xs text-muted-foreground">
                    End your current authenticated session and return to the Login screen.
                  </p>
                </div>
                <Button
                  variant="destructive"
                  onClick={() => {
                    logout();
                    navigate('/login', { replace: true });
                  }}
                >
                  Sign Out
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={setResetConfirmOpen}
        title="Reset All Workspace Progress?"
        description="This clears all locally stored test attempts, coding submissions, interview reports, bookmarks, and simulated purchases, returning your account to a clean new-user state."
        confirmLabel="Reset Everything"
        destructive
        onConfirm={() => {
          resetDemoProgress();
          toast({
            tone: 'success',
            title: 'Workspace reset complete',
            description: 'All local progress and simulated purchases have been cleared.',
          });
        }}
      />
    </div>
  );
}
