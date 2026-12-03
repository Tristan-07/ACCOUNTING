/**
 * auth.js
 * Supabase Auth & Role-Based Access Control (RBAC) Service
 * Designed for ITELEC 101 - BSIT 3A Philippine Government Accounting System
 *
 * Strict Password Rules:
 * - Minimum 8 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one numeric digit (0-9)
 * - At least one special symbol (?!@#$%^&*...)
 */

const AuthService = {
  SESSION_KEY: 'ITELEC101_SUPABASE_SESSION_V2',

  ROLES: {
    admin: {
      label: 'Administrator',
      permissions: [
        'create_transaction', 'edit_draft', 'delete_draft', 'submit_transaction',
        'review_transaction', 'approve_transaction', 'reject_transaction',
        'post_transaction', 'cancel_transaction', 'view_audit_logs',
        'manage_users', 'manage_settings', 'upload_attachment', 'export_reports'
      ]
    },
    user: {
      label: 'User',
      permissions: [
        'create_transaction', 'edit_draft', 'delete_draft', 'submit_transaction',
        'upload_attachment', 'export_reports'
      ]
    },
    accounting_staff: {
      label: 'User (Staff)',
      permissions: [
        'create_transaction', 'edit_draft', 'delete_draft', 'submit_transaction',
        'upload_attachment', 'export_reports'
      ]
    },
    reviewer: {
      label: 'User',
      permissions: ['create_transaction', 'edit_draft', 'submit_transaction', 'upload_attachment', 'export_reports']
    },
    approver: {
      label: 'User',
      permissions: ['create_transaction', 'edit_draft', 'submit_transaction', 'upload_attachment', 'export_reports']
    },
    accountant: {
      label: 'User',
      permissions: ['create_transaction', 'edit_draft', 'submit_transaction', 'upload_attachment', 'export_reports']
    },
    auditor: {
      label: 'User',
      permissions: ['export_reports']
    }
  },

  /**
   * Validate password strictly against the 5 security rules
   */
  validatePassword(password) {
    if (!password) {
      return {
        length: false,
        upper: false,
        lower: false,
        number: false,
        special: false,
        score: 0,
        isValid: false,
        message: 'Password is required'
      };
    }

    const hasLength = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasLower = /[a-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasSpecial = /[?!@#$%^&*()_+=\-[\]{};:'",.<>/?\\|`~]/.test(password);

    let score = 0;
    if (hasLength) score++;
    if (hasUpper) score++;
    if (hasLower) score++;
    if (hasNumber) score++;
    if (hasSpecial) score++;

    let strengthLabel = 'Very Weak';
    let strengthColor = '#ef4444';
    if (score === 2) {
      strengthLabel = 'Weak';
      strengthColor = '#f97316';
    } else if (score === 3) {
      strengthLabel = 'Moderate';
      strengthColor = '#eab308';
    } else if (score === 4) {
      strengthLabel = 'Strong';
      strengthColor = '#3b82f6';
    } else if (score === 5) {
      strengthLabel = 'Very Strict & Secure ✅';
      strengthColor = '#10b981';
    }

    const isValid = score === 5;

    return {
      length: hasLength,
      upper: hasUpper,
      lower: hasLower,
      number: hasNumber,
      special: hasSpecial,
      score,
      strengthLabel,
      strengthColor,
      isValid,
      message: isValid ? 'Password meets all strict criteria' : 'Password does not meet all strict requirements'
    };
  },

  /**
   * Register a new user via Supabase Auth (profiles row is auto-created by DB trigger)
   */
  async register({ fullName, email, password, confirmPassword, agency, department, role }) {
    if (!fullName || !email || !password) {
      return { success: false, error: 'Please complete all required fields.' };
    }

    const cleanEmail = email.trim().toLowerCase();
    const passwordCheck = this.validatePassword(password);
    if (!passwordCheck.isValid) {
      return {
        success: false,
        error: 'Password failed strict security requirements! Must have 8+ characters, Uppercase, Lowercase, Number, and Special symbol (?!@#).'
      };
    }

    if (password !== confirmPassword) {
      return { success: false, error: 'Passwords do not match!' };
    }

    if (!window.SupabaseService) {
      return { success: false, error: 'Supabase service is not available.' };
    }

    // Disallow admin self-registration on client (only one Admin account is permitted)
    const safeRole = 'user';

    try {
      const authData = await SupabaseService.authSignUp(cleanEmail, password, {
        full_name: fullName.trim(),
        agency: (agency || 'Government Agency / State University').trim(),
        department: (department || 'Accounting Division').trim(),
        role: safeRole
      });

      // If email confirmation is required by Supabase project settings
      if (!authData.access_token) {
        return {
          success: true,
          requiresEmailConfirmation: true,
          user: {
            id: authData.user ? authData.user.id : null,
            fullName: fullName.trim(),
            email: cleanEmail,
            role: safeRole,
            agency: (agency || 'Government Agency / State University').trim()
          }
        };
      }

      SupabaseService.setSession(authData.access_token);
      const profile = authData.user ? await SupabaseService.getProfile(authData.user.id) : null;
      if (profile && profile.is_active === false) {
        await SupabaseService.authSignOut();
        return {
          success: true,
          pendingApproval: true,
          user: {
            id: authData.user.id,
            fullName: fullName.trim(),
            email: cleanEmail,
            role: safeRole
          }
        };
      }
      const userObj = this._buildUserObj(authData.user, profile, {
        fullName: fullName.trim(),
        agency: (agency || 'Government Agency / State University').trim(),
        department: (department || 'Accounting Division').trim(),
        role: safeRole
      });

      this._saveSession(authData, userObj);
      return { success: true, user: userObj, uploadedToCloud: true };
    } catch (err) {
      // Graceful offline/DNS fallback when Supabase host cannot be resolved
      if (err && (err.name === 'TypeError' || /Failed to fetch|NetworkError|ERR_NAME_NOT_RESOLVED/i.test(err.message))) {
        const offlineUser = {
          id: 'offline_' + Date.now(),
          email: cleanEmail,
          fullName: fullName.trim(),
          role: safeRole,
          agency: (agency || 'Government Agency / State University').trim(),
          department: (department || 'Accounting Division').trim(),
          designation: this.getRoleLabel(safeRole),
          isOffline: true
        };
        this._saveSession({ access_token: null, refresh_token: null, expires_in: 86400 }, offlineUser);
        return { success: true, user: offlineUser, uploadedToCloud: false, offlineMode: true };
      }
      return { success: false, error: err.message || 'Registration failed.' };
    }
  },

  /**
   * Sign in via Supabase Auth and load authoritative role from public.profiles
   */
  async login(email, password) {
    if (!email || !password) {
      return { success: false, error: 'Please provide both email and password.' };
    }

    if (!window.SupabaseService) {
      return { success: false, error: 'Supabase service is not available.' };
    }

    const cleanEmail = email.trim().toLowerCase();

    try {
      const authData = await SupabaseService.authSignIn(cleanEmail, password);
      SupabaseService.setSession(authData.access_token);

      const profile = await SupabaseService.getProfile(authData.user.id);
      if (profile && profile.is_active === false) {
        await SupabaseService.authSignOut();
        return { success: false, error: 'Your account is pending Administrator approval. Please wait for the Admin to approve your account.' };
      }

      const userObj = this._buildUserObj(authData.user, profile);
      this._saveSession(authData, userObj);
      return { success: true, user: userObj };
    } catch (err) {
      // Graceful offline/DNS fallback for demo accounts when Supabase is unreachable
      if (err && (err.name === 'TypeError' || /Failed to fetch|NetworkError|ERR_NAME_NOT_RESOLVED/i.test(err.message))) {
        const offlineDemos = {
          'instructor@itelec101.edu.ph': { id: 'offline_admin', fullName: 'Prof. Instructor (Offline)', role: 'admin', agency: 'BPSU / ITELEC 101', department: 'CICT' },
          'student@bsit3a.edu.ph': { id: 'offline_staff', fullName: 'BSIT 3A Student (Offline)', role: 'accounting_staff', agency: 'BPSU / ITELEC 101', department: 'Accounting Division' }
        };
        const demo = offlineDemos[cleanEmail];
        if (demo && ((cleanEmail === 'instructor@itelec101.edu.ph' && password === 'Instructor123?!') || (cleanEmail === 'student@bsit3a.edu.ph' && password === 'Student123?!'))) {
          const offlineUser = { ...demo, email: cleanEmail, designation: this.getRoleLabel(demo.role), isOffline: true };
          this._saveSession({ access_token: null, refresh_token: null, expires_in: 86400 }, offlineUser);
          return { success: true, user: offlineUser, offlineMode: true };
        }
        return { success: false, error: 'Cannot reach Supabase server (ERR_NAME_NOT_RESOLVED). Check your internet/Supabase URL, or use a Demo account for Offline Mode.' };
      }
      return { success: false, error: err.message || 'Invalid credentials.' };
    }
  },

  /**
   * Initiate Google OAuth sign-in via Supabase Auth
   */
  loginWithGoogle() {
    if (!window.SupabaseService) {
      return { success: false, error: 'Supabase service is not available.' };
    }
    if (window.location.protocol === 'file:') {
      return { success: false, error: 'Google Sign-In requires running on http://localhost or https:// (use Live Server or npx serve).' };
    }
    window.location.href = SupabaseService.getGoogleOAuthUrl();
    return { success: true };
  },

  /**
   * Handle OAuth / Email Confirmation hash callback (#access_token=...)
   */
  async handleOAuthCallback() {
    if (!window.location.hash || !window.location.hash.includes('access_token=')) {
      return null;
    }
    try {
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');
      const expiresIn = parseInt(hashParams.get('expires_in') || '3600', 10);

      if (!accessToken || !window.SupabaseService) return null;

      SupabaseService.setSession(accessToken);
      const authUser = await SupabaseService.authGetUser(accessToken);
      const profile = await SupabaseService.getProfile(authUser.id);

      const userObj = this._buildUserObj(authUser, profile);
      userObj.isActive = profile ? profile.is_active !== false : false;
      userObj.needsOnboarding = !!(profile && profile.is_active === false && profile.role !== 'admin');

      if (profile && profile.is_active === false && profile.role !== 'admin') {
        // Keep token briefly only if we want to let them update agency/department, then sign out
        this._saveSession({
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: expiresIn
        }, userObj);
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
        }
        return userObj;
      }

      this._saveSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: expiresIn
      }, userObj);

      // Clean sensitive token from URL bar
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      }
      return userObj;
    } catch (e) {
      console.warn('OAuth callback error:', e);
      return null;
    }
  },

  /**
   * Restore and refresh session on page load
   */
  async restoreSession() {
    try {
      // First check if returning from Google OAuth or Email Confirmation link
      const oauthUser = await this.handleOAuthCallback();
      if (oauthUser) return oauthUser;

      const raw = localStorage.getItem(this.SESSION_KEY);
      if (!raw) return null;

      let session = JSON.parse(raw);
      if (!session || !session.user) {
        this.logout();
        return null;
      }

      if (session.user.isOffline || !session.accessToken) {
        return session.user;
      }

      const nowSec = Math.floor(Date.now() / 1000);
      if (session.expiresAt && nowSec >= session.expiresAt - 60) {
        if (!session.refreshToken) {
          this.logout();
          return null;
        }
        const refreshed = await SupabaseService.authRefresh(session.refreshToken);
        SupabaseService.setSession(refreshed.access_token);
        const profile = await SupabaseService.getProfile(refreshed.user.id);
        if (profile && profile.is_active === false) {
          this.logout();
          return null;
        }
        const userObj = this._buildUserObj(refreshed.user, profile);
        session = this._saveSession(refreshed, userObj);
        return session.user;
      }

      SupabaseService.setSession(session.accessToken);
      // Refresh authoritative profile role from DB if online
      if (session.user && session.user.id) {
        const profile = await SupabaseService.getProfile(session.user.id).catch(() => null);
        if (profile) {
          if (profile.is_active === false) {
            this.logout();
            return null;
          }
          session.user = this._buildUserObj({ id: session.user.id, email: session.user.email }, profile);
          localStorage.setItem(this.SESSION_KEY, JSON.stringify(session));
        }
      }
      return session.user;
    } catch (e) {
      this.logout();
      return null;
    }
  },

  _buildUserObj(authUser, profile, fallback = {}) {
    const meta = (authUser && authUser.user_metadata) || {};
    return {
      id: authUser ? authUser.id : (profile ? profile.id : null),
      email: (profile && profile.email) || (authUser && authUser.email) || '',
      fullName: (profile && profile.full_name) || meta.full_name || fallback.fullName || 'Accounting User',
      role: (profile && profile.role) || meta.role || fallback.role || 'accounting_staff',
      agency: (profile && profile.agency) || meta.agency || fallback.agency || 'Government Agency',
      department: (profile && profile.department) || meta.department || fallback.department || 'Accounting Division',
      designation: (profile && profile.designation) || 'Accounting Officer'
    };
  },

  _saveSession(authData, userObj) {
    const expiresIn = authData.expires_in || 3600;
    const session = {
      accessToken: authData.access_token,
      refreshToken: authData.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + expiresIn,
      user: userObj,
      loggedInAt: new Date().toISOString()
    };
    localStorage.setItem(this.SESSION_KEY, JSON.stringify(session));
    return session;
  },

  getCurrentUser() {
    try {
      const raw = localStorage.getItem(this.SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed ? parsed.user : null;
    } catch (e) {
      return null;
    }
  },

  isAuthenticated() {
    const u = this.getCurrentUser();
    return u !== null && u.isActive !== false;
  },

  isAdmin() {
    const u = this.getCurrentUser();
    return !!(u && u.role === 'admin' && u.isActive !== false);
  },

  getRoleLabel(role) {
    return (this.ROLES[role] && this.ROLES[role].label) || role || 'User';
  },

  hasRole(...roles) {
    const user = this.getCurrentUser();
    if (!user) return false;
    return roles.includes(user.role);
  },

  can(permission) {
    const user = this.getCurrentUser();
    if (!user) return false;
    const roleDef = this.ROLES[user.role];
    if (!roleDef) return false;
    return roleDef.permissions.includes(permission);
  },

  async logout() {
    localStorage.removeItem(this.SESSION_KEY);
    // Clean up legacy v1 session/user keys if present
    localStorage.removeItem('ITELEC101_USER_SESSION');
    localStorage.removeItem('ITELEC101_USERS_STORE');
    if (window.SupabaseService) {
      await SupabaseService.authSignOut();
    }
  }
};

if (typeof window !== 'undefined') {
  window.AuthService = AuthService;
}
