/**
 * app.js
 * Main Controller for Philippine Government Accounting System (GAM / COA)
 * Connects UI, calculations, storage, dynamic table rendering, and PDF printing.
 */

(function () {
  'use strict';

  // Application State
  const state = {
    currentFormId: 'app5_gl',
    formData: {},
    isDirty: false,
    activeTransaction: null, // Set when viewing/editing a DB transaction
    lastDbSyncAt: null
  };

  /**
   * Accessible Confirmation / Reason Dialog (replaces window.confirm / window.prompt)
   */
  function openConfirmDialog({
    title = 'Confirm Action',
    message = '',
    requireReason = false,
    reasonRequired = false,
    defaultReason = '',
    okLabel = 'Confirm',
    okClass = 'btn-primary'
  }) {
    return new Promise((resolve) => {
      const modal = document.getElementById('confirmActionModal');
      const titleEl = document.getElementById('confirmModalTitle');
      const msgEl = document.getElementById('confirmModalMessage');
      const reasonWrap = document.getElementById('confirmModalReasonWrap');
      const reasonInput = document.getElementById('confirmModalReasonInput');
      const btnOk = document.getElementById('btnConfirmOk');
      const btnCancel = document.getElementById('btnConfirmCancel');

      if (!modal || !btnOk || !btnCancel) {
        if (requireReason) {
          const r = window.prompt(message, defaultReason);
          resolve(r === null ? { confirmed: false, reason: '' } : { confirmed: true, reason: r });
        } else {
          resolve({ confirmed: window.confirm(message), reason: '' });
        }
        return;
      }

      titleEl.textContent = title;
      msgEl.textContent = message;
      reasonWrap.style.display = requireReason ? 'block' : 'none';
      reasonInput.value = defaultReason;
      btnOk.textContent = okLabel;
      btnOk.className = `btn ${okClass}`;
      modal.classList.add('open');

      function cleanup(result) {
        modal.classList.remove('open');
        btnOk.removeEventListener('click', onOk);
        btnCancel.removeEventListener('click', onCancel);
        resolve(result);
      }

      function onOk() {
        const reason = reasonInput.value.trim();
        if (requireReason && reasonRequired && !reason) {
          showToast('Please enter a reason before continuing.', 'warning');
          reasonInput.focus();
          return;
        }
        cleanup({ confirmed: true, reason });
      }

      function onCancel() {
        cleanup({ confirmed: false, reason: '' });
      }

      btnOk.addEventListener('click', onOk);
      btnCancel.addEventListener('click', onCancel);
    });
  }

  // DOM Elements cache
  const DOM = {
    formContainer: document.getElementById('formContainer'),
    currentAppendix: document.getElementById('currentAppendix'),
    currentTitle: document.getElementById('currentTitle'),
    statusBalance: document.getElementById('statusBalance'),
    statusMessage: document.getElementById('statusMessage'),
    btnPrint: document.getElementById('btnPrint'),
    btnSave: document.getElementById('btnSave'),
    btnSaveCloud: document.getElementById('btnSaveCloud'),
    btnLoadSample: document.getElementById('btnLoadSample'),
    btnClear: document.getElementById('btnClear'),
    btnRecordsModal: document.getElementById('btnRecordsModal'),
    btnExportModal: document.getElementById('btnExportModal'),
    btnHelpModal: document.getElementById('btnHelpModal'),
    btnSqlModal: document.getElementById('btnSqlModal'),
    supabaseStatusPill: document.getElementById('supabaseStatusPill'),
    supabaseStatusText: document.getElementById('supabaseStatusText'),
    recordsModal: document.getElementById('recordsModal'),
    exportModal: document.getElementById('exportModal'),
    helpModal: document.getElementById('helpModal'),
    sqlModal: document.getElementById('sqlModal'),
    btnCopySql: document.getElementById('btnCopySql'),
    sqlSchemaContent: document.getElementById('sqlSchemaContent'),
    navItems: document.querySelectorAll('.nav-item'),
    toastContainer: document.getElementById('toastContainer'),
    // Views and Navigation
    viewHome: document.getElementById('viewHome'),
    viewAbout: document.getElementById('viewAbout'),
    viewAuth: document.getElementById('viewAuth'),
    viewWorkspace: document.getElementById('viewWorkspace'),
    btnNavHome: document.getElementById('btnNavHome'),
    btnNavAbout: document.getElementById('btnNavAbout'),
    btnNavWorkspace: document.getElementById('btnNavWorkspace'),
    btnNavLogin: document.getElementById('btnNavLogin'),
    btnNavRegister: document.getElementById('btnNavRegister'),
    btnNavLogout: document.getElementById('btnNavLogout'),
    navBrandLogo: document.getElementById('navBrandLogo'),
    navGuestActions: document.getElementById('navGuestActions'),
    navUserActions: document.getElementById('navUserActions'),
    navUserDisplayName: document.getElementById('navUserDisplayName'),
    navUserRole: document.getElementById('navUserRole')
  };

  /**
   * Escape HTML special characters to prevent XSS in dynamic templates
   */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Initialize Application
   */
  async function init() {
    const restoredUser = await AuthService.restoreSession();
    setupViewsAndAuth();
    setupNavigation();
    setupTransactionManagement();
    setupGlobalActions();
    setupModals();
    setupSupabase();

    // Load initial form
    loadForm(state.currentFormId);

    // Handle Google OAuth first-time onboarding / pending approval
    if (restoredUser && restoredUser.needsOnboarding) {
      switchView('auth');
      openOAuthOnboardingModal(restoredUser);
      return;
    }

    // Initial view routing based on authentication
    if (AuthService.isAuthenticated()) {
      applyRoleBasedWorkspaceUI();
      switchView('workspace');
      showWorkspaceMode('dashboard');
      if (window._refreshDashboard) window._refreshDashboard();
    } else {
      switchView('home');
    }

    // Auto-save draft periodically
    setInterval(() => {
      if (state.isDirty) {
        AccountingStorage.saveDraft(state.currentFormId, state.formData);
        showStatus('Draft auto-saved');
        state.isDirty = false;
      }
    }, 4000);
  }

  /**
   * Show Toast Notification
   */
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${message}</span>`;
    DOM.toastContainer.appendChild(toast);

    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function showStatus(text) {
    if (DOM.statusMessage) {
      DOM.statusMessage.textContent = text;
    }
  }

  /**
   * Master View Switching Controller
   * Switches cleanly between Overview (home), Specifications (about), Auth (auth), and Workspace (workspace)
   */
  function switchView(viewName) {
    const allViews = ['home', 'about', 'auth', 'workspace'];
    allViews.forEach((name) => {
      const v = document.getElementById(
        name === 'home' ? 'viewHome' :
        name === 'about' ? 'viewAbout' :
        name === 'auth' ? 'viewAuth' : 'viewWorkspace'
      );
      if (v) {
        if (name === viewName) {
          v.classList.add('active');
          v.style.setProperty('display', name === 'workspace' ? 'flex' : 'block', 'important');
        } else {
          v.classList.remove('active');
          v.style.setProperty('display', 'none', 'important');
        }
      }
    });

    const navBtns = {
      home: document.getElementById('btnNavHome'),
      about: document.getElementById('btnNavAbout'),
      workspace: document.getElementById('btnNavWorkspace')
    };
    Object.keys(navBtns).forEach((k) => {
      const btn = navBtns[k];
      if (btn) {
        if (k === viewName) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      }
    });

    window.scrollTo(0, 0);
  }

  /**
   * Separate Admin vs User Sidebar & Dashboard Labels
   */
  function applyRoleBasedWorkspaceUI() {
    const isAdmin = AuthService.isAdmin();
    const adminGroup = document.getElementById('sidebarAdminGroup');
    const btnApprovals = document.getElementById('btnNavApprovals');
    const btnDashApprovals = document.getElementById('btnDashApprovals');
    const dashTitle = document.getElementById('dashHeadingTitle');
    const dashSub = document.getElementById('dashHeadingSub');

    if (adminGroup) adminGroup.style.display = isAdmin ? 'block' : 'none';
    if (btnApprovals) btnApprovals.style.display = isAdmin ? 'flex' : 'none';
    if (btnDashApprovals) btnDashApprovals.style.display = isAdmin ? 'inline-flex' : 'none';

    if (dashTitle) {
      dashTitle.textContent = isAdmin ? 'Administrator Dashboard' : 'My Accounting Dashboard';
    }
    if (dashSub) {
      dashSub.textContent = isAdmin
        ? 'System-wide oversight: approve users, review & post transactions, and audit records'
        : 'Manage your own transactions, drafts, and generated accounting forms';
    }
  }

  /**
   * Open Google OAuth Role & Profile Completion Modal
   */
  function openOAuthOnboardingModal(oauthUser) {
    const modal = document.getElementById('oauthOnboardingModal');
    const agencyInp = document.getElementById('oauthAgencyInput');
    const deptInp = document.getElementById('oauthDeptInput');
    const btnSave = document.getElementById('btnSaveOAuthProfile');
    if (!modal || !btnSave) return;

    if (agencyInp) agencyInp.value = oauthUser.agency || '';
    if (deptInp) deptInp.value = oauthUser.department || '';
    modal.classList.add('open');

    btnSave.onclick = async () => {
      try {
        btnSave.disabled = true;
        btnSave.textContent = 'Saving...';
        await SupabaseService.updateProfile(oauthUser.id, {
          agency: (agencyInp && agencyInp.value.trim()) || 'Government Agency / State University',
          department: (deptInp && deptInp.value.trim()) || 'Accounting Division'
        });
        await AuthService.logout();
        modal.classList.remove('open');
        showToast('Account profile saved! Your account is now pending Administrator approval.', 'info');
        switchAuthTab('login');
      } catch (err) {
        await AuthService.logout();
        modal.classList.remove('open');
        showToast('Profile pending Administrator approval: ' + err.message, 'info');
      } finally {
        btnSave.disabled = false;
        btnSave.textContent = 'Save & Request Admin Approval';
      }
    };
  }

  /**
   * Update Navigation Bar based on user authentication state
   */
  function updateUserNav() {
    const user = AuthService.getCurrentUser();
    const btnNavWorkspace = document.getElementById('btnNavWorkspace');
    const navGuestActions = document.getElementById('navGuestActions');
    const navUserActions = document.getElementById('navUserActions');
    const navUserDisplayName = document.getElementById('navUserDisplayName');
    const navUserRole = document.getElementById('navUserRole');

    if (user) {
      if (btnNavWorkspace) btnNavWorkspace.style.display = 'inline-flex';
      if (navGuestActions) navGuestActions.style.display = 'none';
      if (navUserActions) navUserActions.style.display = 'flex';
      if (navUserDisplayName) navUserDisplayName.textContent = user.fullName.split(' ')[0];
      if (navUserRole) navUserRole.textContent = `(${AuthService.getRoleLabel(user.role)})`;
    } else {
      if (btnNavWorkspace) btnNavWorkspace.style.display = 'none';
      if (navGuestActions) navGuestActions.style.display = 'flex';
      if (navUserActions) navUserActions.style.display = 'none';
    }
  }

  /**
   * Views Navigation & Authentication Controller
   */
  function setupViewsAndAuth() {
    updateUserNav();

    // Top navbar buttons
    if (DOM.btnNavHome) DOM.btnNavHome.addEventListener('click', () => switchView('home'));
    if (DOM.btnNavAbout) DOM.btnNavAbout.addEventListener('click', () => switchView('about'));
    if (DOM.btnNavWorkspace) {
      DOM.btnNavWorkspace.addEventListener('click', () => {
        if (AuthService.isAuthenticated()) {
          switchView('workspace');
        } else {
          showToast('Please sign in or use Demo credentials to access the Workspace.', 'info');
          switchView('auth');
          switchAuthTab('login');
        }
      });
    }

    if (DOM.navBrandLogo) {
      DOM.navBrandLogo.addEventListener('click', () => {
        if (AuthService.isAuthenticated()) {
          switchView('workspace');
        } else {
          switchView('home');
        }
      });
    }

    // Guest Auth buttons
    if (DOM.btnNavLogin) {
      DOM.btnNavLogin.addEventListener('click', () => {
        switchView('auth');
        switchAuthTab('login');
      });
    }

    if (DOM.btnNavRegister) {
      DOM.btnNavRegister.addEventListener('click', () => {
        switchView('auth');
        switchAuthTab('register');
      });
    }

    // Hero Section CTAs
    const btnHeroLaunch = document.getElementById('btnHeroLaunchWorkspace');
    if (btnHeroLaunch) {
      btnHeroLaunch.addEventListener('click', () => {
        if (AuthService.isAuthenticated()) {
          switchView('workspace');
        } else {
          showToast('Please sign in or use Demo credentials to access the Accounting Workspace.', 'info');
          switchView('auth');
          switchAuthTab('login');
        }
      });
    }

    const btnHeroLearn = document.getElementById('btnHeroLearnMore');
    if (btnHeroLearn) btnHeroLearn.addEventListener('click', () => switchView('about'));

    const btnHeroCreate = document.getElementById('btnHeroCreateAccount');
    if (btnHeroCreate) {
      btnHeroCreate.addEventListener('click', () => {
        switchView('auth');
        switchAuthTab('register');
      });
    }

    const btnAboutGo = document.getElementById('btnAboutGoWorkspace');
    if (btnAboutGo) {
      btnAboutGo.addEventListener('click', () => {
        if (AuthService.isAuthenticated()) {
          switchView('workspace');
        } else {
          showToast('Please sign in or use Demo credentials to access the Accounting Workspace.', 'info');
          switchView('auth');
          switchAuthTab('login');
        }
      });
    }

    // Back to overview button from workspace toolbar
    const btnWorkspaceBackHome = document.getElementById('btnWorkspaceBackHome');
    if (btnWorkspaceBackHome) {
      btnWorkspaceBackHome.addEventListener('click', () => switchView('home'));
    }

    // Showcase Cards click -> directly opens form in workspace if authenticated, else routes to login
    document.querySelectorAll('[data-launch-form]').forEach((card) => {
      card.addEventListener('click', () => {
        const targetForm = card.getAttribute('data-launch-form');
        if (AuthService.isAuthenticated()) {
          switchView('workspace');
          // Update sidebar active item
          DOM.navItems.forEach((n) => {
            if (n.getAttribute('data-form') === targetForm) {
              n.classList.add('active');
            } else {
              n.classList.remove('active');
            }
          });
          loadForm(targetForm);
        } else {
          showToast('Please sign in or use Demo credentials to access this form in the Workspace.', 'info');
          switchView('auth');
          switchAuthTab('login');
        }
      });
    });

    // Auth Switcher Tabs
    const tabLogin = document.getElementById('tabAuthLogin');
    const tabRegister = document.getElementById('tabAuthRegister');
    const formLogin = document.getElementById('formLogin');
    const formRegister = document.getElementById('formRegister');

    function switchAuthTab(tab) {
      if (tab === 'login') {
        if (tabLogin) tabLogin.classList.add('active');
        if (tabRegister) tabRegister.classList.remove('active');
        if (formLogin) formLogin.style.display = 'block';
        if (formRegister) formRegister.style.display = 'none';
      } else {
        if (tabRegister) tabRegister.classList.add('active');
        if (tabLogin) tabLogin.classList.remove('active');
        if (formRegister) formRegister.style.display = 'block';
        if (formLogin) formLogin.style.display = 'none';
      }
    }

    if (tabLogin) tabLogin.addEventListener('click', () => switchAuthTab('login'));
    if (tabRegister) tabRegister.addEventListener('click', () => switchAuthTab('register'));

    // Password Show/Hide Toggle
    const toggleLoginPwd = document.getElementById('toggleLoginPwd');
    const loginPwd = document.getElementById('loginPassword');
    if (toggleLoginPwd && loginPwd) {
      toggleLoginPwd.addEventListener('click', () => {
        loginPwd.type = loginPwd.type === 'password' ? 'text' : 'password';
      });
    }

    const toggleRegPwd = document.getElementById('toggleRegPwd');
    const regPwd = document.getElementById('regPassword');
    if (toggleRegPwd && regPwd) {
      toggleRegPwd.addEventListener('click', () => {
        regPwd.type = regPwd.type === 'password' ? 'text' : 'password';
      });
    }

    // STRICT PASSWORD LIVE VALIDATION LISTENER
    if (regPwd) {
      regPwd.addEventListener('input', (e) => {
        const val = e.target.value;
        const check = AuthService.validatePassword(val);

        function updateCrit(id, isValid) {
          const el = document.getElementById(id);
          if (el) {
            el.className = isValid ? 'criterion-item valid' : 'criterion-item';
            const icon = el.querySelector('.criterion-icon');
            if (icon) icon.innerHTML = isValid ? '✓' : '&bull;';
          }
        }

        updateCrit('critLength', check.length);
        updateCrit('critUpper', check.upper);
        updateCrit('critLower', check.lower);
        updateCrit('critNumber', check.number);
        updateCrit('critSpecial', check.special);

        const bar = document.getElementById('pwdStrengthBar');
        const label = document.getElementById('pwdStrengthLabel');
        if (bar && label) {
          bar.style.width = ((check.score / 5) * 100) + '%';
          bar.style.backgroundColor = check.strengthColor;
          label.textContent = check.strengthLabel;
          label.style.color = check.strengthColor;
        }
      });
    }

    // Confirm Password Match Check
    const regConfirm = document.getElementById('regConfirmPassword');
    if (regConfirm && regPwd) {
      const checkMatch = () => {
        const p1 = regPwd.value;
        const p2 = regConfirm.value;
        const feedback = document.getElementById('pwdMatchFeedback');
        if (!feedback) return;

        if (!p2) {
          feedback.style.display = 'none';
          return;
        }

        feedback.style.display = 'block';
        if (p1 === p2) {
          feedback.style.color = '#34d399';
          feedback.textContent = '✓ Passwords match';
        } else {
          feedback.style.color = '#ef4444';
          feedback.textContent = '✗ Passwords do not match';
        }
      };

      regConfirm.addEventListener('input', checkMatch);
      regPwd.addEventListener('input', checkMatch);
    }

    // Registration Form Submit
    if (formRegister) {
      formRegister.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fullName = document.getElementById('regFullName').value;
        const email = document.getElementById('regEmail').value;
        const agency = document.getElementById('regAgency').value;
        const departmentEl = document.getElementById('regDepartment');
        const roleEl = document.getElementById('regRole');
        const department = departmentEl ? departmentEl.value : '';
        const role = roleEl ? roleEl.value : 'accounting_staff';
        const password = document.getElementById('regPassword').value;
        const confirmPassword = document.getElementById('regConfirmPassword').value;

        const res = await AuthService.register({ fullName, email, agency, department, role, password, confirmPassword });
        if (res.success) {
          if (res.requiresEmailConfirmation) {
            showToast('Account created! Please check your email to confirm your account, then wait for Admin approval.', 'info');
            switchAuthTab('login');
          } else if (res.pendingApproval) {
            showToast('Account registered! Waiting for Administrator approval before you can sign in.', 'info');
            switchAuthTab('login');
          } else if (res.offlineMode) {
            showToast(`Welcome, ${res.user.fullName}! Running in Offline Mode (Supabase host unreachable).`, 'warning');
            updateUserNav();
            applyRoleBasedWorkspaceUI();
            switchView('workspace');
            showWorkspaceMode('dashboard');
            if (window._refreshDashboard) window._refreshDashboard();
          } else {
            showToast(`Welcome, ${res.user.fullName}! Account created in Supabase Auth.`, 'success');
            updateUserNav();
            applyRoleBasedWorkspaceUI();
            switchView('workspace');
            showWorkspaceMode('dashboard');
            if (window._refreshDashboard) window._refreshDashboard();
          }
        } else {
          alert('Registration Error: ' + res.error);
        }
      });
    }

    // Login Form Submit
    if (formLogin) {
      formLogin.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value;
        const password = document.getElementById('loginPassword').value;

        const res = await AuthService.login(email, password);
        if (res.success) {
          showToast(`Welcome back, ${res.user.fullName}!`, 'success');
          updateUserNav();
          applyRoleBasedWorkspaceUI();
          switchView('workspace');
          showWorkspaceMode('dashboard');
          if (window._refreshDashboard) window._refreshDashboard();
        } else {
          alert('Sign-In Error: ' + res.error);
        }
      });
    }

    // Google OAuth Button
    const btnGoogleLogin = document.getElementById('btnGoogleLogin');
    if (btnGoogleLogin) {
      btnGoogleLogin.addEventListener('click', () => {
        const res = AuthService.loginWithGoogle();
        if (!res.success) {
          alert(res.error);
        }
      });
    }

    // Demo Fill Pills
    const demoInst = document.getElementById('demoInstructor');
    if (demoInst) {
      demoInst.addEventListener('click', () => {
        document.getElementById('loginEmail').value = 'instructor@itelec101.edu.ph';
        document.getElementById('loginPassword').value = 'Instructor123?!';
        showToast('Filled Instructor credentials', 'info');
      });
    }

    const demoStud = document.getElementById('demoStudent');
    if (demoStud) {
      demoStud.addEventListener('click', () => {
        document.getElementById('loginEmail').value = 'student@bsit3a.edu.ph';
        document.getElementById('loginPassword').value = 'Student123?!';
        showToast('Filled Student credentials', 'info');
      });
    }

    // Logout
    if (DOM.btnNavLogout) {
      DOM.btnNavLogout.addEventListener('click', async () => {
        await AuthService.logout();
        updateUserNav();
        showToast('Logged out successfully', 'info');
        switchView('home');
      });
    }
  }

  /**
   * Switch between Form Viewport, Transaction Management, Approval Center, Ledgers & Inventory
   */
  function showWorkspaceMode(mode) {
    const formVp = document.getElementById('formViewport');
    const txView = document.getElementById('txManagementView');
    const appView = document.getElementById('approvalsCenterView');
    const glView = document.getElementById('glLedgerView');
    const slView = document.getElementById('slLedgerView');
    const invView = document.getElementById('inventoryView');
    const toolbar = document.querySelector('.form-actions-toolbar');

    const btnMap = {
      dashboard: document.getElementById('btnNavDashboard'),
      transactions: document.getElementById('btnNavTransactions'),
      records: document.getElementById('btnNavRecordsCenter'),
      approvals: document.getElementById('btnNavApprovals'),
      gl: document.getElementById('btnNavGLView'),
      sl: document.getElementById('btnNavSLView'),
      lr: document.getElementById('btnNavLRView'),
      inventory: document.getElementById('btnNavInventory'),
      reports: document.getElementById('btnNavReports'),
      audit: document.getElementById('btnNavAudit'),
      users: document.getElementById('btnNavUsers'),
      settings: document.getElementById('btnNavSettings')
    };

    const dashView = document.getElementById('dashboardView');
    const rptView = document.getElementById('reportsCenterView');
    const auditView = document.getElementById('auditTrailView');
    const usersView = document.getElementById('usersView');
    const settingsView = document.getElementById('settingsView');
    const rcView = document.getElementById('recordsCenterView');
    const lrView = document.getElementById('lrLedgerView');
    if (formVp) formVp.style.display = mode === 'form' ? 'flex' : 'none';
    if (toolbar) toolbar.style.display = mode === 'form' ? 'flex' : 'none';
    if (dashView) dashView.classList.toggle('active', mode === 'dashboard');
    if (rptView) rptView.classList.toggle('active', mode === 'reports');
    if (auditView) auditView.classList.toggle('active', mode === 'audit');
    if (usersView) usersView.classList.toggle('active', mode === 'users');
    if (settingsView) settingsView.classList.toggle('active', mode === 'settings');
    if (txView) txView.classList.toggle('active', mode === 'transactions');
    if (rcView) rcView.classList.toggle('active', mode === 'records');
    if (appView) appView.classList.toggle('active', mode === 'approvals');
    if (glView) glView.classList.toggle('active', mode === 'gl');
    if (slView) slView.classList.toggle('active', mode === 'sl');
    if (lrView) lrView.classList.toggle('active', mode === 'lr');
    if (invView) invView.classList.toggle('active', mode === 'inventory');

    Object.keys(btnMap).forEach((k) => {
      if (btnMap[k]) btnMap[k].classList.toggle('active', mode === k);
    });

    if (mode !== 'form') {
      DOM.navItems.forEach((n) => n.classList.remove('active'));
    }

    const bc = document.getElementById('workspaceBreadcrumb');
    const labels = {
      dashboard: 'Everyday Work / Dashboard',
      transactions: 'Everyday Work / Transactions',
      records: 'Everyday Work / Records Center',
      approvals: 'Everyday Work / Approval Center',
      gl: 'Ledgers & Reports / General Ledger (Posted)',
      sl: 'Ledgers & Reports / Subsidiary Ledger (Posted)',
      lr: 'Ledgers & Reports / Liquidation Report (DB)',
      inventory: 'Ledgers & Reports / Inventory Management',
      reports: 'Ledgers & Reports / Reports Center',
      audit: 'Administration / Audit Trail',
      users: 'Administration / User Management',
      settings: 'Administration / System Settings',
      form: 'Official COA / GAM Form View'
    };
    if (bc) bc.textContent = labels[mode] || 'Workspace';

    const sidebar = document.querySelector('.app-sidebar');
    if (sidebar) sidebar.classList.remove('mobile-open');
  }

  /**
   * Navigation Setup
   */
  function setupNavigation() {
    const btnMobileSidebar = document.getElementById('btnMobileSidebar');
    const sidebarEl = document.querySelector('.app-sidebar');
    if (btnMobileSidebar && sidebarEl) {
      btnMobileSidebar.addEventListener('click', () => {
        sidebarEl.classList.toggle('mobile-open');
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
        if (sidebarEl) sidebarEl.classList.remove('mobile-open');
      }
    });
    const btnNavDash = document.getElementById('btnNavDashboard');
    if (btnNavDash) {
      btnNavDash.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('dashboard');
        if (window._refreshDashboard) window._refreshDashboard();
      });
    }

    const btnNavRpt = document.getElementById('btnNavReports');
    if (btnNavRpt) {
      btnNavRpt.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('reports');
      });
    }

    const btnNavAudit = document.getElementById('btnNavAudit');
    if (btnNavAudit) {
      btnNavAudit.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('audit');
        if (window._refreshAuditTrail) window._refreshAuditTrail();
      });
    }

    const btnNavUsers = document.getElementById('btnNavUsers');
    if (btnNavUsers) {
      btnNavUsers.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('users');
        if (window._refreshUsersView) window._refreshUsersView();
      });
    }

    const btnNavSettings = document.getElementById('btnNavSettings');
    if (btnNavSettings) {
      btnNavSettings.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('settings');
        if (window._refreshSettingsView) window._refreshSettingsView();
      });
    }

    const btnSidebarPdf = document.getElementById('btnSidebarDownloadPdf');
    if (btnSidebarPdf) {
      btnSidebarPdf.addEventListener('click', () => {
        const formVp = document.getElementById('formViewport');
        if (formVp && formVp.style.display !== 'none') {
          renderForm();
        }
        showToast('Choose "Save as PDF" as the destination in the print dialog.', 'info');
        window.print();
      });
    }

    const btnSidebarPrint = document.getElementById('btnSidebarPrint');
    if (btnSidebarPrint) {
      btnSidebarPrint.addEventListener('click', () => {
        const formVp = document.getElementById('formViewport');
        if (formVp && formVp.style.display !== 'none') {
          renderForm();
        }
        window.print();
      });
    }

    const btnToggleManual = document.getElementById('btnToggleManualForms');
    const manualSection = document.getElementById('manualFormsSection');
    const manualArrow = document.getElementById('manualFormsArrow');
    if (btnToggleManual && manualSection) {
      btnToggleManual.addEventListener('click', () => {
        const isOpen = manualSection.style.display !== 'none';
        manualSection.style.display = isOpen ? 'none' : 'block';
        btnToggleManual.setAttribute('aria-expanded', String(!isOpen));
        if (manualArrow) manualArrow.innerHTML = isOpen ? '&#9656;' : '&#9662;';
      });
    }

    const btnNavTx = document.getElementById('btnNavTransactions');
    if (btnNavTx) {
      btnNavTx.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('transactions');
        if (window._refreshTransactionsTable) window._refreshTransactionsTable();
      });
    }

    const btnNavRc = document.getElementById('btnNavRecordsCenter');
    if (btnNavRc) {
      btnNavRc.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('records');
        if (window._refreshRecordsCenter) window._refreshRecordsCenter();
      });
    }

    const btnNavApp = document.getElementById('btnNavApprovals');
    if (btnNavApp) {
      btnNavApp.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('approvals');
        if (window._refreshApprovalsQueue) window._refreshApprovalsQueue();
      });
    }

    const btnNavGL = document.getElementById('btnNavGLView');
    if (btnNavGL) {
      btnNavGL.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('gl');
        if (window._refreshGLView) window._refreshGLView();
      });
    }

    const btnNavSL = document.getElementById('btnNavSLView');
    if (btnNavSL) {
      btnNavSL.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('sl');
        if (window._refreshSLView) window._refreshSLView();
      });
    }

    const btnNavLR = document.getElementById('btnNavLRView');
    if (btnNavLR) {
      btnNavLR.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('lr');
        if (window._refreshLRView) window._refreshLRView();
      });
    }

    const btnNavInv = document.getElementById('btnNavInventory');
    if (btnNavInv) {
      btnNavInv.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('inventory');
        if (window._refreshInventoryView) window._refreshInventoryView();
      });
    }

    DOM.navItems.forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        showWorkspaceMode('form');
        const formId = item.getAttribute('data-form');
        if (formId) {
          if (formId !== state.currentFormId || state.activeTransaction !== null) {
            if (!state.activeTransaction) {
              AccountingStorage.saveDraft(state.currentFormId, state.formData);
            }
            loadForm(formId, null, null);
          }
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          item.classList.add('active');
        }
      });
    });
  }

  /**
   * Load Form into DOM
   */
  function loadForm(formId, customData = null, txRecord = null) {
    state.currentFormId = formId;
    state.activeTransaction = txRecord || null;

    const formMeta = AccountingForms.formsList.find((f) => f.id === formId);
    if (formMeta) {
      DOM.currentAppendix.textContent = formMeta.appendix;
      DOM.currentTitle.textContent = formMeta.name;
    }

    // Check for draft or saved data
    if (customData) {
      state.formData = JSON.parse(JSON.stringify(customData));
    } else {
      const draft = AccountingStorage.getDraft(formId);
      if (draft) {
        state.formData = draft;
        showToast(`Resumed saved draft for ${formMeta ? formMeta.appendix : formId}`, 'info');
      } else {
        // Pre-load sample data initially so form is immediately complete and demonstrative!
        state.formData = AccountingForms.getSampleData(formId);
      }
    }

    renderForm();
  }

  /**
   * Setup Action Buttons
   */
  function setupGlobalActions() {
    // Print to PDF
    DOM.btnPrint.addEventListener('click', () => {
      renderForm();
      window.print();
    });

    // Save Local Record
    DOM.btnSave.addEventListener('click', () => {
      const formMeta = AccountingForms.formsList.find((f) => f.id === state.currentFormId);
      const entity = state.formData.entityName || 'Agency';
      const defaultTitle = `${formMeta ? formMeta.appendix : state.currentFormId} - ${entity.substring(0, 30)}`;
      const title = prompt('Enter a label/title for this local record:', defaultTitle);
      if (title !== null) {
        AccountingStorage.saveRecord(state.currentFormId, title, state.formData);
        showToast('Record saved to local database!', 'success');
      }
    });

    // Save to Cloud (Supabase)
    DOM.btnSaveCloud.addEventListener('click', async () => {
      if (!window.SupabaseService) {
        showToast('Supabase service not loaded', 'warning');
        return;
      }

      // Check status
      if (SupabaseService.connectionState === 'needs_schema') {
        alert('Supabase table "accounting_records" has not been created yet in your Supabase project.\n\nPlease open "Supabase SQL", copy the SQL script, and run it in your Supabase SQL Editor first!');
        openSqlModal();
        return;
      }

      const formMeta = AccountingForms.formsList.find((f) => f.id === state.currentFormId);
      const entity = state.formData.entityName || 'Agency';
      const defaultTitle = `${formMeta ? formMeta.appendix : state.currentFormId} - ${entity.substring(0, 30)}`;
      const title = prompt('Enter a record title for Supabase Cloud database:', defaultTitle);
      
      if (title !== null) {
        showToast('Saving to Supabase Cloud...', 'info');
        const res = await SupabaseService.saveRecord(state.currentFormId, formMeta ? formMeta.appendix : '', title, state.formData);
        if (res.success) {
          AccountingStorage.saveRecord(state.currentFormId, title, state.formData); // local backup
          showToast('Saved successfully to Supabase Cloud! ☁️', 'success');
        } else {
          alert('Error saving to Supabase: ' + res.error);
        }
      }
    });

    // Load Sample Data
    DOM.btnLoadSample.addEventListener('click', () => {
      if (confirm('Load realistic sample government accounting data for this form? (Current unsaved edits will be replaced)')) {
        state.formData = AccountingForms.getSampleData(state.currentFormId);
        AccountingStorage.saveDraft(state.currentFormId, state.formData);
        renderForm();
        showToast('Loaded sample data successfully!', 'success');
      }
    });

    // Clear Form
    DOM.btnClear.addEventListener('click', () => {
      if (confirm('Clear this form to a blank template?')) {
        state.formData = AccountingForms.getDefaultData(state.currentFormId);
        AccountingStorage.saveDraft(state.currentFormId, state.formData);
        renderForm();
        showToast('Form cleared.', 'warning');
      }
    });
  }

  /**
   * Setup Supabase Cloud Connection & Status
   */
  async function setupSupabase() {
    if (!window.SupabaseService) return;

    function updatePill(status, text) {
      if (!DOM.supabaseStatusPill) return;
      DOM.supabaseStatusPill.className = `supabase-status-pill ${status}`;
      DOM.supabaseStatusText.textContent = text;
    }

    updatePill('checking', 'Supabase: Checking...');

    const res = await SupabaseService.init();
    if (res.state === 'connected') {
      updatePill('connected', 'Supabase: Connected');
      showStatus('Supabase Cloud Database connected');
    } else if (res.state === 'needs_schema') {
      updatePill('needs_schema', 'Supabase: Run Schema');
      showStatus('Supabase online - click "Supabase SQL" to create tables');
    } else {
      updatePill('offline', 'Supabase: Offline');
    }

    // Click pill to open SQL schema
    if (DOM.supabaseStatusPill) {
      DOM.supabaseStatusPill.addEventListener('click', () => {
        openSqlModal();
      });
    }

    if (DOM.btnSqlModal) {
      DOM.btnSqlModal.addEventListener('click', () => {
        openSqlModal();
      });
    }

    if (DOM.btnCopySql) {
      DOM.btnCopySql.addEventListener('click', () => {
        if (DOM.sqlSchemaContent) {
          DOM.sqlSchemaContent.select();
          navigator.clipboard.writeText(DOM.sqlSchemaContent.value).then(() => {
            showToast('SQL schema copied to clipboard! Paste into Supabase SQL Editor.', 'success');
          }).catch(() => {
            document.execCommand('copy');
            showToast('SQL schema copied to clipboard!', 'success');
          });
        }
      });
    }
  }

  function openSqlModal() {
    if (DOM.sqlSchemaContent && window.SupabaseService) {
      DOM.sqlSchemaContent.value = SupabaseService.getSchemaSql();
    }
    DOM.sqlModal.classList.add('open');
  }

  /**
   * Modals Setup
   */
  function setupModals() {
    // Open Records Modal
    if (DOM.btnRecordsModal) {
      DOM.btnRecordsModal.addEventListener('click', () => {
        openRecordsModal();
      });
    }

    // Open Export/Import Modal
    if (DOM.btnExportModal) {
      DOM.btnExportModal.addEventListener('click', () => {
        openExportModal();
      });
    }

    // Open Help/About Modal (if present)
    if (DOM.btnHelpModal && DOM.helpModal) {
      DOM.btnHelpModal.addEventListener('click', () => {
        DOM.helpModal.classList.add('open');
      });
    }

    // Close buttons
    document.querySelectorAll('.modal-close, [data-dismiss="modal"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.remove('open'));
      });
    });

    // Close modal on backdrop click
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          backdrop.classList.remove('open');
        }
      });
    });
  }

  let activeRecordsTab = 'cloud'; // 'cloud' | 'local'

  function openRecordsModal(tab = 'cloud') {
    activeRecordsTab = tab;
    const tabCloud = document.getElementById('tabCloudRecords');
    const tabLocal = document.getElementById('tabLocalRecords');

    if (tabCloud && tabLocal) {
      tabCloud.onclick = () => openRecordsModal('cloud');
      tabLocal.onclick = () => openRecordsModal('local');

      if (activeRecordsTab === 'cloud') {
        tabCloud.classList.add('active');
        tabLocal.classList.remove('active');
        renderCloudRecords();
      } else {
        tabLocal.classList.add('active');
        tabCloud.classList.remove('active');
        renderLocalRecords();
      }
    } else {
      renderLocalRecords();
    }

    DOM.recordsModal.classList.add('open');
  }

  async function renderCloudRecords() {
    const listContainer = document.getElementById('savedRecordsList');
    listContainer.innerHTML = '<p style="text-align:center; padding: 25px; color: #666;">☁️ Connecting to Supabase Cloud and fetching records...</p>';

    if (!window.SupabaseService) {
      listContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: #c5221f;">Supabase service is unavailable.</p>';
      return;
    }

    try {
      const records = await SupabaseService.getRecords();

      if (!records || records.length === 0) {
        listContainer.innerHTML = `
          <div style="text-align:center; padding: 30px; color: #666;">
            <p style="font-size: 11pt; margin-bottom: 8px;">No records found in Supabase Cloud.</p>
            <p style="font-size: 9pt; color: #888;">Fill out any form and click <strong>"☁️ Save to Cloud"</strong> to save entries directly into your Supabase database!</p>
          </div>
        `;
        return;
      }

      let html = `
        <table class="records-table">
          <thead>
            <tr>
              <th>Appendix</th>
              <th>Record Title</th>
              <th>Entity</th>
              <th>Date Saved</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
      `;

      records.forEach((rec) => {
        const savedDate = new Date(rec.created_at || rec.created_date).toLocaleString();
        html += `
          <tr>
            <td><strong>${rec.appendix || rec.form_id}</strong></td>
            <td>${rec.title}</td>
            <td><small>${rec.entity_name || '-'}</small></td>
            <td><small>${savedDate}</small></td>
            <td style="text-align: right; white-space: nowrap;">
              <button class="btn btn-primary" style="padding: 3px 8px; font-size: 8.5pt;" data-load-cloud="${rec.id}">Load</button>
              <button class="btn btn-danger" style="padding: 3px 8px; font-size: 8.5pt;" data-del-cloud="${rec.id}">Delete</button>
            </td>
          </tr>
        `;
      });

      html += '</tbody></table>';
      listContainer.innerHTML = html;

      // Bind Cloud Load & Delete
      listContainer.querySelectorAll('[data-load-cloud]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-load-cloud');
          try {
            const rec = await SupabaseService.getRecordById(id);
            if (rec && rec.form_data) {
              DOM.navItems.forEach((n) => {
                if (n.getAttribute('data-form') === rec.form_id) {
                  n.classList.add('active');
                } else {
                  n.classList.remove('active');
                }
              });
              loadForm(rec.form_id, rec.form_data);
              DOM.recordsModal.classList.remove('open');
              showToast(`Loaded Cloud record: ${rec.title}`, 'success');
            }
          } catch (e) {
            alert('Failed to load cloud record: ' + e.message);
          }
        });
      });

      listContainer.querySelectorAll('[data-del-cloud]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-del-cloud');
          if (confirm('Delete this record from Supabase Cloud permanently?')) {
            const res = await SupabaseService.deleteRecord(id);
            if (res.success) {
              showToast('Deleted from Supabase Cloud', 'warning');
              renderCloudRecords();
            } else {
              alert('Error deleting: ' + res.error);
            }
          }
        });
      });

    } catch (err) {
      listContainer.innerHTML = `
        <div style="text-align:center; padding: 25px; color: #c5221f;">
          <p style="font-weight: bold; margin-bottom: 6px;">⚠️ Unable to query Supabase table</p>
          <p style="font-size: 9pt; color: #666; margin-bottom: 12px;">${err.message}</p>
          <button class="btn btn-primary" onclick="document.getElementById('btnSqlModal').click()">📜 Open Supabase SQL Query to Create Tables</button>
        </div>
      `;
    }
  }

  function renderLocalRecords() {
    const listContainer = document.getElementById('savedRecordsList');
    const records = AccountingStorage.getAllRecords();

    if (!records || records.length === 0) {
      listContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: #888;">No saved local records found. Click "Save Local" on any form to archive entries.</p>';
    } else {
      let html = `
        <table class="records-table">
          <thead>
            <tr>
              <th>Form</th>
              <th>Record Title</th>
              <th>Date Saved</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
      `;

      records.forEach((rec) => {
        const formMeta = AccountingForms.formsList.find((f) => f.id === rec.formId);
        const appLabel = formMeta ? formMeta.appendix : rec.formId;
        const savedDate = new Date(rec.savedAt).toLocaleString();

        html += `
          <tr>
            <td><strong>${appLabel}</strong></td>
            <td>${rec.title}</td>
            <td><small>${savedDate}</small></td>
            <td style="text-align: right; white-space: nowrap;">
              <button class="btn btn-primary" style="padding: 3px 8px; font-size: 8.5pt;" data-load-record="${rec.id}">Load</button>
              <button class="btn btn-danger" style="padding: 3px 8px; font-size: 8.5pt;" data-del-record="${rec.id}">Delete</button>
            </td>
          </tr>
        `;
      });

      html += '</tbody></table>';
      listContainer.innerHTML = html;

      // Bind Load & Delete
      listContainer.querySelectorAll('[data-load-record]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-load-record');
          const rec = AccountingStorage.getRecordById(id);
          if (rec) {
            DOM.navItems.forEach((n) => {
              if (n.getAttribute('data-form') === rec.formId) {
                n.classList.add('active');
              } else {
                n.classList.remove('active');
              }
            });
            loadForm(rec.formId, rec.data);
            DOM.recordsModal.classList.remove('open');
            showToast(`Loaded local record: ${rec.title}`, 'success');
          }
        });
      });

      listContainer.querySelectorAll('[data-del-record]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-del-record');
          if (confirm('Delete this local record permanently?')) {
            AccountingStorage.deleteRecord(id);
            renderLocalRecords();
            showToast('Local record deleted', 'warning');
          }
        });
      });
    }
  }

  function openExportModal() {
    const exportText = document.getElementById('exportJsonText');
    exportText.value = AccountingStorage.exportData();

    document.getElementById('btnDownloadBackup').onclick = () => {
      AccountingStorage.downloadBackupFile();
      showToast('Backup file downloaded', 'success');
    };

    document.getElementById('btnImportBackup').onclick = () => {
      const input = document.getElementById('importJsonText').value.trim();
      if (!input) {
        alert('Please paste a valid JSON backup string to import.');
        return;
      }
      const res = AccountingStorage.importData(input);
      if (res.success) {
        showToast(`Imported ${res.count} record(s) successfully!`, 'success');
        DOM.exportModal.classList.remove('open');
        document.getElementById('importJsonText').value = '';
      } else {
        alert('Import Error: ' + res.error);
      }
    };

    DOM.exportModal.classList.add('open');
  }

  /**
   * Main Form Rendering Dispatcher
   */
  function renderForm() {
    DOM.statusBalance.innerHTML = '';

    switch (state.currentFormId) {
      case 'app5_gl':
        renderGeneralLedger();
        break;
      case 'app6_sl':
        renderSubsidiaryLedger();
        break;
      case 'app32_dv':
        renderDisbursementVoucher();
        break;
      case 'app35_rci':
        renderReportOfChecksIssued();
        break;
      case 'app36_jev':
        renderJournalEntryVoucher();
        break;
      case 'app44_lr':
        renderLiquidationReport();
        break;
      case 'app57_slc':
        renderSuppliesLedgerCard();
        break;
      case 'app58_sc':
        renderStockCard();
        break;
      case 'app60_pr':
        renderPurchaseRequest();
        break;
      case 'app61_po':
        renderPurchaseOrder();
        break;
      default:
        DOM.formContainer.innerHTML = '<p>Unknown form requested.</p>';
    }

    bindGenericFormInputs();
    applyDatabaseDocumentContext();
  }

  /**
   * Apply Database-First Document Banner & Read-Only Protection (Phase 7)
   */
  function applyDatabaseDocumentContext() {
    const existingBanner = document.getElementById('dbDocBanner');
    if (existingBanner) existingBanner.remove();

    const tx = state.activeTransaction;
    if (!tx) return;

    const user = AuthService.getCurrentUser();
    const isGeneratedSummary = !!(tx && tx.isGeneratedSummary);
    const isEditableDraft = !isGeneratedSummary && (tx.status === 'Draft' || tx.status === 'Rejected') &&
      (AuthService.hasRole('admin') || (user && tx.created_by === user.id));

    const banner = document.createElement('div');
    banner.id = 'dbDocBanner';
    banner.className = 'screen-only';
    banner.style.cssText = 'width:100%; max-width:900px; box-sizing:border-box; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; background:#0d2b45; color:#f8fafc; padding:10px 16px; border-radius:8px; margin-bottom:14px; font-size:8.5pt; border-left:4px solid #0d9488;';
    const syncText = state.lastDbSyncAt ? `Last synced: ${state.lastDbSyncAt}` : 'Synced from Supabase';
    banner.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
        <strong>${isGeneratedSummary ? 'Database-Generated Form:' : 'DB Document:'} ${escapeHtml(tx.document_no)}</strong>
        <span class="status-badge status-${String(tx.status).toLowerCase().replace(/\s+/g, '-')}">${escapeHtml(tx.status)}</span>
        <span id="dbSyncStatusText" style="color:#cbd5e1;">${isEditableDraft ? (state.isDirty ? 'Unsaved changes — ' : '') + syncText : 'Read-Only Official Preview (Generated from Supabase)'}</span>
      </div>
      <div style="display:flex; gap:8px;">
        ${isEditableDraft ? '<button type="button" class="btn btn-success" id="btnSyncFormToDb" style="padding:4px 10px; font-size:8pt;">Sync Changes to DB</button>' : ''}
        ${!isGeneratedSummary ? '<button type="button" class="btn btn-outline" id="btnRefreshFormFromDb" style="padding:4px 10px; font-size:8pt;">Refresh from DB</button>' : ''}
      </div>
    `;

    DOM.formContainer.prepend(banner);

    if (!isEditableDraft) {
      DOM.formContainer.querySelectorAll('input, textarea, select').forEach((el) => {
        el.setAttribute('readonly', 'readonly');
        if (el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'radio') {
          el.setAttribute('disabled', 'disabled');
        }
      });
      DOM.formContainer.querySelectorAll('#btnAddRow, #btnAddParticular, #btnAddEntry, .btn-add-table-row, .btn-del-row').forEach((btn) => {
        btn.style.display = 'none';
      });
    }

    const btnSync = document.getElementById('btnSyncFormToDb');
    if (btnSync) {
      btnSync.addEventListener('click', async () => {
        try {
          btnSync.disabled = true;
          btnSync.textContent = 'Syncing...';
          const payload = TransactionService.fromFormData(state.currentFormId, state.formData, tx);
          const updated = await TransactionService.updateTransaction(tx.id, payload);
          state.isDirty = false;
          state.lastDbSyncAt = new Date().toLocaleTimeString();
          loadForm(updated.form_id, TransactionService.toFormData(updated), updated);
          showToast(`Synced ${updated.document_no} changes to Supabase!`, 'success');
        } catch (err) {
          showToast('Sync Error: ' + err.message, 'warning');
          btnSync.disabled = false;
          btnSync.textContent = 'Sync Changes to DB';
        }
      });
    }

    const btnRef = document.getElementById('btnRefreshFormFromDb');
    if (btnRef) {
      btnRef.addEventListener('click', async () => {
        if (state.isDirty) {
          const c = await openConfirmDialog({
            title: 'Discard Unsaved Edits?',
            message: 'You have unsaved changes on this form. Refreshing from Supabase will overwrite them.',
            okLabel: 'Discard & Refresh',
            okClass: 'btn-warning'
          });
          if (!c.confirmed) return;
        }
        try {
          const fresh = await TransactionService.getTransactionById(tx.id);
          state.isDirty = false;
          state.lastDbSyncAt = new Date().toLocaleTimeString();
          loadForm(fresh.form_id, TransactionService.toFormData(fresh), fresh);
          showToast(`Refreshed ${fresh.document_no} from Supabase.`, 'info');
        } catch (err) {
          showToast('Refresh Error: ' + err.message, 'warning');
        }
      });
    }
  }

  /**
   * Generic input change handler that marks form as dirty
   */
  function bindGenericFormInputs() {
    const inputs = DOM.formContainer.querySelectorAll('input, select, textarea');
    inputs.forEach((input) => {
      const field = input.getAttribute('data-field');
      if (field) {
        input.addEventListener('input', (e) => {
          state.formData[field] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
          state.isDirty = true;
        });
      }
    });
  }

  // =========================================================================
  // 1. APPENDIX 5: GENERAL LEDGER
  // =========================================================================
  function renderGeneralLedger() {
    const d = state.formData;
    const calc = AccountingCalc.calculateLedger(d.rows || [], d.normalBalance || 'debit');
    d.rows = calc.rows;

    let rowsHtml = '';
    calc.rows.forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><input type="date" value="${row.date || ''}" data-row-idx="${idx}" data-col="date"></td>
          <td><textarea data-row-idx="${idx}" data-col="particulars">${row.particulars || ''}</textarea></td>
          <td class="center"><input type="text" value="${row.ref || ''}" data-row-idx="${idx}" data-col="ref"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" value="${row.debit || ''}" placeholder="0.00" data-row-idx="${idx}" data-col="debit"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" value="${row.credit || ''}" placeholder="0.00" data-row-idx="${idx}" data-col="credit"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(row.balance)}</td>
          <td class="row-action-col"><button type="button" class="btn-del-row" data-del-idx="${idx}" title="Delete Row">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 5</div>
        <div class="form-main-title">GENERAL LEDGER</div>

        <div class="form-header-grid">
          <div class="field-line">
            <span class="field-label">Entity Name :</span>
            <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}" placeholder="Name of Government Agency / School">
          </div>
          <div class="field-line">
            <span class="field-label">Fund Cluster :</span>
            <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}" placeholder="01 - Regular Agency Fund">
          </div>
          <div class="field-line">
            <span class="field-label">Account Title :</span>
            <input type="text" class="field-input-underline" data-field="accountTitle" value="${d.accountTitle || ''}" placeholder="e.g. Cash - Modified Disbursement System (MDS)">
          </div>
          <div class="field-line">
            <span class="field-label">UACS Object Code :</span>
            <input type="text" class="field-input-underline" data-field="uacsObjectCode" value="${d.uacsObjectCode || ''}" placeholder="e.g. 1-01-04-040">
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th rowspan="2" style="width: 13%;">Date</th>
              <th rowspan="2" style="width: 37%;">Particulars</th>
              <th rowspan="2" style="width: 14%;">Ref.</th>
              <th colspan="3" style="width: 36%;">Amount</th>
              <th rowspan="2" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th style="width: 12%;">Debit</th>
              <th style="width: 12%;">Credit</th>
              <th style="width: 12%;">Balance</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="3" class="center font-bold">Totals</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.finalBalance)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Transaction Row
        </button>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.rows, () => renderGeneralLedger());
  }

  // =========================================================================
  // 2. APPENDIX 6: SUBSIDIARY LEDGER
  // =========================================================================
  function renderSubsidiaryLedger() {
    const d = state.formData;
    const calc = AccountingCalc.calculateLedger(d.rows || [], d.normalBalance || 'debit');
    d.rows = calc.rows;

    let rowsHtml = '';
    calc.rows.forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><input type="date" value="${row.date || ''}" data-row-idx="${idx}" data-col="date"></td>
          <td><textarea data-row-idx="${idx}" data-col="particulars">${row.particulars || ''}</textarea></td>
          <td class="center"><input type="text" value="${row.ref || ''}" data-row-idx="${idx}" data-col="ref"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" value="${row.debit || ''}" placeholder="0.00" data-row-idx="${idx}" data-col="debit"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" value="${row.credit || ''}" placeholder="0.00" data-row-idx="${idx}" data-col="credit"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(row.balance)}</td>
          <td class="row-action-col"><button type="button" class="btn-del-row" data-del-idx="${idx}" title="Delete Row">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 6</div>
        <div class="form-main-title">SUBSIDIARY LEDGER</div>

        <div class="form-header-grid">
          <div class="field-line">
            <span class="field-label">Entity Name :</span>
            <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}" placeholder="Agency Name">
          </div>
          <div class="field-line">
            <span class="field-label">Fund Cluster :</span>
            <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}" placeholder="01 - Regular Agency Fund">
          </div>
        </div>

        <div class="sl-header-box">
          <div class="sl-header-left">
            <div class="field-line" style="margin-bottom: 4px;">
              <span class="field-label" style="width: 130px;">Account of :</span>
              <input type="text" class="field-input-underline" data-field="accountOf" value="${d.accountOf || ''}" placeholder="Supplier / Customer / Employee Name">
            </div>
            <div class="field-line" style="margin-bottom: 4px;">
              <span class="field-label" style="width: 130px;">Office/Address :</span>
              <input type="text" class="field-input-underline" data-field="officeAddress" value="${d.officeAddress || ''}">
            </div>
            <div class="field-line" style="margin-bottom: 4px;">
              <span class="field-label" style="width: 130px;">Contact Person :</span>
              <input type="text" class="field-input-underline" data-field="contactPerson" value="${d.contactPerson || ''}">
            </div>
            <div class="field-line">
              <span class="field-label" style="width: 130px;">Contact No./Email :</span>
              <input type="text" class="field-input-underline" data-field="contactNumberEmail" value="${d.contactNumberEmail || ''}">
            </div>
          </div>
          <div class="sl-header-right">
            <div style="font-weight: bold; text-align: center; border-bottom: 1px solid #000; padding-bottom: 4px; margin-bottom: 6px;">
              Account Code
            </div>
            <div class="field-line" style="margin-bottom: 4px;">
              <span class="field-label" style="width: 40px;">GL :</span>
              <input type="text" class="field-input-underline" data-field="glCode" value="${d.glCode || ''}" placeholder="e.g. 2-01-01-010">
            </div>
            <div class="field-line">
              <span class="field-label" style="width: 40px;">SL :</span>
              <input type="text" class="field-input-underline" data-field="slCode" value="${d.slCode || ''}" placeholder="e.g. SL-001">
            </div>
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th rowspan="2" style="width: 13%;">Date</th>
              <th rowspan="2" style="width: 37%;">Particulars</th>
              <th rowspan="2" style="width: 14%;">Ref.</th>
              <th colspan="3" style="width: 36%;">Amount</th>
              <th rowspan="2" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th style="width: 12%;">Debit</th>
              <th style="width: 12%;">Credit</th>
              <th style="width: 12%;">Balance</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="3" class="center font-bold">Totals</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.finalBalance)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Subsidiary Row
        </button>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.rows, () => renderSubsidiaryLedger());
  }

  // =========================================================================
  // 3. APPENDIX 32: DISBURSEMENT VOUCHER
  // =========================================================================
  function renderDisbursementVoucher() {
    const d = state.formData;
    const calc = AccountingCalc.calculateDV(d.particularsRows || [], d.accountingEntries || []);
    d.particularsRows = calc.particulars;
    d.accountingEntries = calc.accountingEntries;

    // Balance tag status in toolbar
    DOM.statusBalance.innerHTML = calc.isBalanced
      ? `<span class="balance-tag balanced">✓ Accounting Entries Balanced (₱ ${AccountingCalc.formatCurrency(calc.totalDebit)})</span>`
      : `<span class="balance-tag unbalanced">⚠️ Entries Out of Balance! Diff: ₱ ${AccountingCalc.formatCurrency(calc.difference)}</span>`;

    // Particulars rows
    let partHtml = '';
    (d.particularsRows || []).forEach((row, idx) => {
      partHtml += `
        <tr>
          <td><textarea data-part-idx="${idx}" data-col="particulars" style="min-height: 48px;">${row.particulars || ''}</textarea></td>
          <td class="center"><input type="text" data-part-idx="${idx}" data-col="responsibilityCenter" value="${row.responsibilityCenter || ''}"></td>
          <td class="center"><input type="text" data-part-idx="${idx}" data-col="mfoPap" value="${row.mfoPap || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-part-idx="${idx}" data-col="amount" value="${row.amount || ''}"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-part="${idx}">&times;</button></td>
        </tr>
      `;
    });

    // Accounting entries rows
    let acctHtml = '';
    (d.accountingEntries || []).forEach((entry, idx) => {
      acctHtml += `
        <tr>
          <td><input type="text" data-acct-idx="${idx}" data-col="accountTitle" value="${entry.accountTitle || ''}"></td>
          <td class="center"><input type="text" data-acct-idx="${idx}" data-col="uacsCode" value="${entry.uacsCode || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-acct-idx="${idx}" data-col="debit" value="${entry.debit || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-acct-idx="${idx}" data-col="credit" value="${entry.credit || ''}"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-acct="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 32</div>
        <div style="border: 1px solid #000; padding: 4px 8px; margin-bottom: 6px;">
          <div style="display: flex; justify-content: space-between; align-items: baseline;">
            <div style="font-weight: bold; font-size: 11pt; flex: 2;">
              Entity Name : <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}" style="width: 75%;">
            </div>
            <div style="flex: 1; text-align: right; font-weight: bold;">
              Fund Cluster : <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}" style="width: 60%;">
            </div>
          </div>
        </div>

        <div style="display: flex; border: 1px solid #000; border-top: none; margin-bottom: 6px;">
          <div style="flex: 2.5; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 14pt; border-right: 1px solid #000; padding: 10px;">
            DISBURSEMENT VOUCHER
          </div>
          <div style="flex: 1.2; padding: 6px 8px; font-size: 9.5pt;">
            <div style="margin-bottom: 4px;"><strong>Date :</strong> <input type="date" class="field-input-underline" data-field="date" value="${d.date || ''}" style="width: 70%;"></div>
            <div><strong>DV No. :</strong> <input type="text" class="field-input-underline" data-field="dvNo" value="${d.dvNo || ''}" style="width: 65%;"></div>
          </div>
        </div>

        <div class="dv-mode-payment-box">
          <strong>Mode of Payment :</strong>
          <label><input type="radio" name="dv_mode" value="mds_check" ${d.modeOfPayment === 'mds_check' ? 'checked' : ''}> MDS Check</label>
          <label><input type="radio" name="dv_mode" value="commercial_check" ${d.modeOfPayment === 'commercial_check' ? 'checked' : ''}> Commercial Check</label>
          <label><input type="radio" name="dv_mode" value="ada" ${d.modeOfPayment === 'ada' ? 'checked' : ''}> ADA</label>
          <label><input type="radio" name="dv_mode" value="others" ${d.modeOfPayment === 'others' ? 'checked' : ''}> Others (Please specify)</label>
          ${d.modeOfPayment === 'others' ? `<input type="text" class="field-input-underline" data-field="modeOthersSpecify" value="${d.modeOthersSpecify || ''}" style="width: 140px;">` : ''}
        </div>

        <div style="border: 1px solid #000; margin-bottom: 6px; font-size: 9.5pt;">
          <div style="display: grid; grid-template-columns: 2fr 1fr 1fr; border-bottom: 1px solid #000;">
            <div style="padding: 4px 6px; border-right: 1px solid #000;">
              <strong>Payee :</strong> <input type="text" class="field-input-underline" data-field="payee" value="${d.payee || ''}" style="width: 80%;">
            </div>
            <div style="padding: 4px 6px; border-right: 1px solid #000;">
              <strong>TIN/Employee No.:</strong> <input type="text" class="field-input-underline" data-field="tinEmployeeNo" value="${d.tinEmployeeNo || ''}" style="width: 50%;">
            </div>
            <div style="padding: 4px 6px;">
              <strong>ORS/BURS No.:</strong> <input type="text" class="field-input-underline" data-field="orsBursNo" value="${d.orsBursNo || ''}" style="width: 50%;">
            </div>
          </div>
          <div style="padding: 4px 6px;">
            <strong>Address :</strong> <input type="text" class="field-input-underline" data-field="address" value="${d.address || ''}" style="width: 90%;">
          </div>
        </div>

        <!-- Particulars Table -->
        <table class="coa-table" style="margin-top: 0; margin-bottom: 0;">
          <thead>
            <tr>
              <th style="width: 50%;">Particulars</th>
              <th style="width: 18%;">Responsibility Center</th>
              <th style="width: 16%;">MFO/PAP</th>
              <th style="width: 16%;">Amount</th>
              <th class="row-action-col screen-only"></th>
            </tr>
          </thead>
          <tbody>
            ${partHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="3" class="center">Amount Due</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalAmountDue)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>
        <button type="button" class="btn-add-table-row screen-only" id="btnAddPartRow" style="margin: 4px 0 8px 0;">+ Add Particular Row</button>

        <!-- Box A: Certified -->
        <div style="border: 1px solid #000; padding: 6px 8px; font-size: 9pt;">
          <strong>A. Certified:</strong> Expenses/Cash Advance necessary, lawful and incurred under my direct supervision.
          <div style="text-align: center; margin-top: 25px;">
            <input type="text" class="sig-input-name" data-field="certifiedA_name" value="${d.certifiedA_name || ''}"><br>
            <span class="sig-sub-label">Printed Name, Designation and Signature of Supervisor</span>
          </div>
        </div>

        <!-- Box B: Accounting Entry -->
        <div style="border: 1px solid #000; border-top: none; padding: 4px 8px; font-size: 9pt; font-weight: bold;">
          B. Accounting Entry:
        </div>
        <table class="coa-table" style="margin-top: 0; margin-bottom: 0;">
          <thead>
            <tr>
              <th style="width: 48%;">Account Title</th>
              <th style="width: 22%;">UACS Code</th>
              <th style="width: 15%;">Debit</th>
              <th style="width: 15%;">Credit</th>
              <th class="row-action-col screen-only"></th>
            </tr>
          </thead>
          <tbody>
            ${acctHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="2" class="center">Total Accounting Entries</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>
        <button type="button" class="btn-add-table-row screen-only" id="btnAddAcctRow" style="margin: 4px 0 8px 0;">+ Add Accounting Entry Row</button>

        <!-- Box C & D -->
        <div class="dv-cert-grid">
          <div class="dv-cert-col">
            <div style="font-weight: bold; margin-bottom: 4px;">C. Certified:</div>
            <label style="display:block; margin-bottom: 2px;"><input type="checkbox" data-field="certC_cashAvailable" ${d.certC_cashAvailable ? 'checked' : ''}> Cash available</label>
            <label style="display:block; margin-bottom: 2px;"><input type="checkbox" data-field="certC_subjectAda" ${d.certC_subjectAda ? 'checked' : ''}> Subject to Authority to Debit Account (when applicable)</label>
            <label style="display:block; margin-bottom: 6px;"><input type="checkbox" data-field="certC_supportingDocs" ${d.certC_supportingDocs ? 'checked' : ''}> Supporting documents complete and amount claimed proper</label>
            <div class="sig-line-area" style="margin-top: 15px;">
              <input type="text" class="sig-input-name" data-field="headAccounting_name" value="${d.headAccounting_name || ''}"><br>
              <div class="sig-sub-label">Head, Accounting Unit/Authorized Representative</div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="headAccounting_date" value="${d.headAccounting_date || ''}"></div>
            </div>
          </div>
          <div class="dv-cert-col">
            <div style="font-weight: bold; margin-bottom: 4px;">D. Approved for Payment:</div>
            <div class="sig-line-area" style="margin-top: 45px;">
              <input type="text" class="sig-input-name" data-field="agencyHead_name" value="${d.agencyHead_name || ''}"><br>
              <div class="sig-sub-label">Agency Head/Authorized Representative</div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="agencyHead_date" value="${d.agencyHead_date || ''}"></div>
            </div>
          </div>
        </div>

        <!-- Box E: Receipt of Payment -->
        <div style="border: 1px solid #000; border-top: none; padding: 6px 8px; font-size: 8.5pt;">
          <strong>E. Receipt of Payment</strong>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1.5fr 1fr; gap: 8px; margin-top: 4px; border-bottom: 1px solid #000; padding-bottom: 4px;">
            <div>Check/ADA No.: <input type="text" class="field-input-underline" data-field="receipt_checkAdaNo" value="${d.receipt_checkAdaNo || ''}"></div>
            <div>Date: <input type="date" class="field-input-underline" data-field="receipt_date" value="${d.receipt_date || ''}"></div>
            <div>Bank Name & Acct: <input type="text" class="field-input-underline" data-field="receipt_bankAccount" value="${d.receipt_bankAccount || ''}"></div>
            <div>JEV No.: <input type="text" class="field-input-underline" data-field="receipt_jevNo" value="${d.receipt_jevNo || ''}"></div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 10px; margin-top: 4px;">
            <div>Signature over Printed Name: <input type="text" class="field-input-underline" data-field="receipt_signatureName" value="${d.receipt_signatureName || ''}" style="width: 60%;"></div>
            <div>OR No. & Date: <input type="text" class="field-input-underline" data-field="receipt_orNoDate" value="${d.receipt_orNoDate || ''}" style="width: 60%;"></div>
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;

    // Payment mode radios
    DOM.formContainer.querySelectorAll('input[name="dv_mode"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        d.modeOfPayment = e.target.value;
        renderDisbursementVoucher();
      });
    });

    // Particulars Table operations
    DOM.formContainer.querySelector('#btnAddPartRow').addEventListener('click', () => {
      d.particularsRows.push({ particulars: '', responsibilityCenter: '', mfoPap: '', amount: '' });
      renderDisbursementVoucher();
    });

    DOM.formContainer.querySelectorAll('[data-del-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-del-part'), 10);
        d.particularsRows.splice(idx, 1);
        renderDisbursementVoucher();
      });
    });

    DOM.formContainer.querySelectorAll('[data-part-idx]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = parseInt(input.getAttribute('data-part-idx'), 10);
        const col = input.getAttribute('data-col');
        d.particularsRows[idx][col] = col === 'amount' ? AccountingCalc.parseNum(e.target.value) : e.target.value;
        state.isDirty = true;
      });
      if (input.classList.contains('num-input')) {
        input.addEventListener('change', () => renderDisbursementVoucher());
      }
    });

    // Accounting Entries Table operations
    DOM.formContainer.querySelector('#btnAddAcctRow').addEventListener('click', () => {
      d.accountingEntries.push({ accountTitle: '', uacsCode: '', debit: '', credit: '' });
      renderDisbursementVoucher();
    });

    DOM.formContainer.querySelectorAll('[data-del-acct]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-del-acct'), 10);
        d.accountingEntries.splice(idx, 1);
        renderDisbursementVoucher();
      });
    });

    DOM.formContainer.querySelectorAll('[data-acct-idx]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = parseInt(input.getAttribute('data-acct-idx'), 10);
        const col = input.getAttribute('data-col');
        d.accountingEntries[idx][col] = (col === 'debit' || col === 'credit') ? AccountingCalc.parseNum(e.target.value) : e.target.value;
        state.isDirty = true;
      });
      if (input.classList.contains('num-input')) {
        input.addEventListener('change', () => renderDisbursementVoucher());
      }
    });
  }

  // =========================================================================
  // 3B. APPENDIX 35: REPORT OF CHECKS ISSUED (RCI)
  // =========================================================================
  function renderReportOfChecksIssued() {
    const d = state.formData;
    const calc = AccountingCalc.calculateRCI(d.rows || []);
    d.rows = calc.rows;

    let rowsHtml = '';
    calc.rows.forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><input type="date" value="${escapeHtml(row.checkDate || '')}" data-row-idx="${idx}" data-col="checkDate"></td>
          <td class="center"><input type="text" value="${escapeHtml(row.serialNo || '')}" data-row-idx="${idx}" data-col="serialNo" placeholder="1001"></td>
          <td class="center"><input type="text" value="${escapeHtml(row.dvPayrollNo || '')}" data-row-idx="${idx}" data-col="dvPayrollNo" placeholder="26-06-0765"></td>
          <td class="center"><input type="text" value="${escapeHtml(row.orsBursNo || '')}" data-row-idx="${idx}" data-col="orsBursNo" placeholder="2026-06-0614"></td>
          <td><input type="text" value="${escapeHtml(row.payee || '')}" data-row-idx="${idx}" data-col="payee" placeholder="Payee"></td>
          <td class="center"><input type="text" value="${escapeHtml(row.uacsObjectCode || '')}" data-row-idx="${idx}" data-col="uacsObjectCode" placeholder="50207020-00"></td>
          <td><textarea data-row-idx="${idx}" data-col="natureOfPayment" placeholder="Nature of Payment">${escapeHtml(row.natureOfPayment || '')}</textarea></td>
          <td class="right"><input class="num-input" type="number" step="0.01" value="${row.amount || ''}" placeholder="0.00" data-row-idx="${idx}" data-col="amount"></td>
          <td class="row-action-col"><button type="button" class="btn-del-row" data-del-idx="${idx}" title="Delete Row">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 35</div>
        <div class="form-main-title">REPORT OF CHECKS ISSUED</div>
        <div class="form-subtitle">
          <strong>Period Covered :</strong>
          <input type="text" class="field-input-underline" style="width: 220px; text-align: center;" data-field="periodCovered" value="${escapeHtml(d.periodCovered || '')}" placeholder="June 1-30, 2026">
        </div>

        <div class="form-header-grid">
          <div class="field-line">
            <span class="field-label">Entity Name :</span>
            <input type="text" class="field-input-underline" data-field="entityName" value="${escapeHtml(d.entityName || '')}" placeholder="Name of Government Agency / School">
          </div>
          <div class="field-line">
            <span class="field-label">Report No. :</span>
            <input type="text" class="field-input-underline" data-field="reportNo" value="${escapeHtml(d.reportNo || '')}" placeholder="2026-06-06">
          </div>
          <div class="field-line">
            <span class="field-label">Fund Cluster :</span>
            <input type="text" class="field-input-underline" data-field="fundCluster" value="${escapeHtml(d.fundCluster || '')}" placeholder="MDS Current">
          </div>
          <div class="field-line">
            <span class="field-label">Sheet No. :</span>
            <input type="text" class="field-input-underline" data-field="sheetNo" value="${escapeHtml(d.sheetNo || '')}" placeholder="1">
          </div>
          <div class="field-line">
            <span class="field-label">Bank Name/Account No. :</span>
            <input type="text" class="field-input-underline" data-field="bankNameAccount" value="${escapeHtml(d.bankNameAccount || '')}" placeholder="2452-9000-00">
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th colspan="2" style="width: 18%;">Check</th>
              <th rowspan="2" style="width: 11%;">DV/Payroll No.</th>
              <th rowspan="2" style="width: 11%;">ORS/BURS No.</th>
              <th rowspan="2" style="width: 15%;">Payee</th>
              <th rowspan="2" style="width: 11%;">UACS Object Code</th>
              <th rowspan="2" style="width: 22%;">Nature of Payment</th>
              <th rowspan="2" style="width: 12%;">Amount</th>
              <th rowspan="2" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th style="width: 10%;">Date</th>
              <th style="width: 8%;">Serial No.</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="7" class="right font-bold">Grand Total</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.grandTotal)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Check Row
        </button>

        <div style="margin-top: 28px; width: 320px;">
          <div class="field-line" style="margin-bottom: 12px;">
            <span class="field-label">Name of Certifier :</span>
            <input type="text" class="field-input-underline" data-field="certifierName" value="${escapeHtml(d.certifierName || '')}" placeholder="Printed Name">
          </div>
          <div class="field-line">
            <span class="field-label">Position :</span>
            <input type="text" class="field-input-underline" data-field="certifierPosition" value="${escapeHtml(d.certifierPosition || '')}" placeholder="Official Designation">
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.rows, () => renderReportOfChecksIssued());
  }

  // =========================================================================
  // 4. APPENDIX 36: JOURNAL ENTRY VOUCHER
  // =========================================================================
  function renderJournalEntryVoucher() {
    const d = state.formData;
    const calc = AccountingCalc.calculateJEV(d.entries || []);
    d.entries = calc.entries;

    // Balance tag status in toolbar
    DOM.statusBalance.innerHTML = calc.isBalanced
      ? `<span class="balance-tag balanced">✓ JEV Balanced (₱ ${AccountingCalc.formatCurrency(calc.totalDebit)})</span>`
      : `<span class="balance-tag unbalanced">⚠️ Out of Balance! Diff: ₱ ${AccountingCalc.formatCurrency(calc.difference)}</span>`;

    let rowsHtml = '';
    (d.entries || []).forEach((entry, idx) => {
      rowsHtml += `
        <tr>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="responsibilityCenter" value="${entry.responsibilityCenter || ''}"></td>
          <td><textarea data-row-idx="${idx}" data-col="accountsExplanation" style="min-height: 42px;">${entry.accountsExplanation || ''}</textarea></td>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="uacsObjectCode" value="${entry.uacsObjectCode || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="debit" value="${entry.debit || ''}" placeholder="0.00"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="credit" value="${entry.credit || ''}" placeholder="0.00"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}" title="Delete Row">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 36</div>

        <div style="border: 1px solid #000; margin-bottom: 8px;">
          <div style="display: flex;">
            <div style="flex: 3; padding: 8px 12px; border-right: 1px solid #000;">
              <div class="form-main-title" style="margin-top: 5px; margin-bottom: 12px;">JOURNAL ENTRY VOUCHER</div>
              <div class="field-line" style="margin-bottom: 4px;">
                <span class="field-label" style="width: 110px;">Entity Name :</span>
                <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 110px;">Fund Cluster :</span>
                <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}">
              </div>
            </div>
            <div style="flex: 1.5; padding: 12px;">
              <div class="field-line" style="margin-bottom: 10px;">
                <span class="field-label" style="width: 75px;">JEV No.:</span>
                <input type="text" class="field-input-underline" data-field="jevNo" value="${d.jevNo || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 75px;">Date :</span>
                <input type="date" class="field-input-underline" data-field="date" value="${d.date || ''}">
              </div>
            </div>
          </div>
        </div>

        <table class="coa-table" style="margin-top: 0;">
          <thead>
            <tr>
              <th colspan="5" style="background: #fdfdfd; font-size: 10.5pt; text-transform: uppercase;">ACCOUNTING ENTRIES</th>
              <th rowspan="3" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th rowspan="2" style="width: 18%;">Responsibility<br>Center</th>
              <th rowspan="2" style="width: 44%;">Accounts and Explanation</th>
              <th rowspan="2" style="width: 14%;">UACS Object<br>Code</th>
              <th colspan="2" style="width: 24%;">Amount</th>
            </tr>
            <tr>
              <th style="width: 12%;">Debit</th>
              <th style="width: 12%;">Credit</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="3" class="center font-bold">TOTAL</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Accounting Entry Row
        </button>

        <div style="display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #000; margin-top: 10px;">
          <div style="padding: 10px 14px; border-right: 1px solid #000;">
            <div style="font-weight: bold; margin-bottom: 30px;">Prepared by:</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="preparedByName" value="${d.preparedByName || ''}"><br>
              <input type="text" class="sig-sub-label" data-field="preparedByDesignation" value="${d.preparedByDesignation || 'Accounting Personnel'}" style="text-align:center; border:none; width:90%;">
            </div>
          </div>
          <div style="padding: 10px 14px;">
            <div style="font-weight: bold; margin-bottom: 30px;">Certified Correct:</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="certifiedCorrectName" value="${d.certifiedCorrectName || ''}"><br>
              <input type="text" class="sig-sub-label" data-field="certifiedCorrectDesignation" value="${d.certifiedCorrectDesignation || 'Head, Accounting Division/Unit'}" style="text-align:center; border:none; width:90%;">
            </div>
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.entries, () => renderJournalEntryVoucher());
  }

  // =========================================================================
  // 5. APPENDIX 44: LIQUIDATION REPORT
  // =========================================================================
  function renderLiquidationReport() {
    const d = state.formData;
    const calc = AccountingCalc.calculateLiquidation(d.particularsRows || [], d.cashAdvanceAmount, d.refundAmount);
    d.particularsRows = calc.particulars;

    let rowsHtml = '';
    (d.particularsRows || []).forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><textarea data-row-idx="${idx}" data-col="particulars" style="min-height: 28px;">${row.particulars || ''}</textarea></td>
          <td class="right" style="width: 28%;"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="amount" value="${row.amount || ''}"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 44</div>

        <div style="border: 1px solid #000; margin-bottom: 10px;">
          <div style="display: flex;">
            <div style="flex: 2.8; padding: 10px; border-right: 1px solid #000;">
              <div class="form-main-title" style="margin-bottom: 6px;">LIQUIDATION REPORT</div>
              <div class="form-subtitle">
                Period Covered: <input type="text" class="field-input-underline" data-field="periodCovered" value="${d.periodCovered || ''}" style="width: 60%;" placeholder="e.g. Jan 15 - Jan 20, 2026">
              </div>
              <div class="field-line" style="margin-bottom: 4px;">
                <span class="field-label" style="width: 100px;">Entity Name :</span>
                <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 100px;">Fund Cluster :</span>
                <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}">
              </div>
            </div>
            <div style="flex: 1.4; padding: 10px;">
              <div class="field-line" style="margin-bottom: 6px;">
                <span class="field-label" style="width: 75px;">Serial No.:</span>
                <input type="text" class="field-input-underline" data-field="serialNo" value="${d.serialNo || ''}">
              </div>
              <div class="field-line" style="margin-bottom: 6px;">
                <span class="field-label" style="width: 75px;">Date :</span>
                <input type="date" class="field-input-underline" data-field="date" value="${d.date || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 140px;">Responsibility Center Code:</span>
                <input type="text" class="field-input-underline" data-field="responsibilityCenterCode" value="${d.responsibilityCenterCode || ''}">
              </div>
            </div>
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th style="width: 72%;">PARTICULARS</th>
              <th style="width: 28%;">AMOUNT</th>
              <th class="row-action-col screen-only"></th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Particulars Row
        </button>

        <table class="lr-summary-table">
          <tr>
            <td style="width: 72%; font-weight: bold;">TOTAL AMOUNT SPENT</td>
            <td style="width: 28%; text-align: right; font-weight: bold; border-bottom: 2px solid #000;">
              ${AccountingCalc.formatCurrency(calc.totalSpent)}
            </td>
          </tr>
          <tr>
            <td>
              AMOUNT OF CASH ADVANCE PER DV NO. <input type="text" class="field-input-underline" data-field="cashAdvanceDvNo" value="${d.cashAdvanceDvNo || ''}" style="width: 130px;">
              DTD. <input type="date" class="field-input-underline" data-field="cashAdvanceDate" value="${d.cashAdvanceDate || ''}" style="width: 120px;">
            </td>
            <td style="text-align: right;">
              <input class="num-input" type="number" step="0.01" data-field="cashAdvanceAmount" value="${d.cashAdvanceAmount || ''}" placeholder="0.00" style="text-align: right; width: 100%;">
            </td>
          </tr>
          <tr>
            <td>
              AMOUNT REFUNDED PER OR NO. <input type="text" class="field-input-underline" data-field="refundOrNo" value="${d.refundOrNo || ''}" style="width: 130px;">
              DTD. <input type="date" class="field-input-underline" data-field="refundDate" value="${d.refundDate || ''}" style="width: 120px;">
            </td>
            <td style="text-align: right;">
              <input class="num-input" type="number" step="0.01" data-field="refundAmount" value="${d.refundAmount || ''}" placeholder="0.00" style="text-align: right; width: 100%;">
            </td>
          </tr>
          <tr>
            <td style="font-weight: bold;">AMOUNT TO BE REIMBURSED</td>
            <td style="text-align: right; font-weight: bold; border-bottom: 3px double #000;">
              ${AccountingCalc.formatCurrency(calc.amountToReimburse)}
            </td>
          </tr>
        </table>

        <!-- Certifications 3 columns -->
        <div class="lr-cert-3col">
          <div class="lr-cert-col">
            <strong>A Certified:</strong> Correctness of the above data
            <div class="sig-line-area">
              <input type="text" class="sig-input-name" data-field="claimantName" value="${d.claimantName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name<br>Claimant</div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="claimantDate" value="${d.claimantDate || ''}"></div>
            </div>
          </div>
          <div class="lr-cert-col">
            <strong>B Certified:</strong> Purpose of travel / cash advance duly accomplished
            <div class="sig-line-area">
              <input type="text" class="sig-input-name" data-field="supervisorName" value="${d.supervisorName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name<br>Immediate Supervisor</div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="supervisorDate" value="${d.supervisorDate || ''}"></div>
            </div>
          </div>
          <div class="lr-cert-col">
            <strong>C Certified:</strong> Supporting documents complete and proper
            <div class="sig-line-area">
              <input type="text" class="sig-input-name" data-field="headAccountingName" value="${d.headAccountingName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name<br>Head, Accounting Division Unit</div>
              <div style="margin-top: 6px; font-size: 9pt;"><strong>JEV No.:</strong> <input type="text" class="field-input-underline" data-field="headAccountingJevNo" value="${d.headAccountingJevNo || ''}" style="width: 55%;"></div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="headAccountingDate" value="${d.headAccountingDate || ''}"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;

    // Listen to advance / refund changes
    DOM.formContainer.querySelectorAll('input[data-field="cashAdvanceAmount"], input[data-field="refundAmount"]').forEach((inp) => {
      inp.addEventListener('change', () => renderLiquidationReport());
    });

    bindTableEvents(d.particularsRows, () => renderLiquidationReport());
  }

  // =========================================================================
  // 6. APPENDIX 57: SUPPLIES LEDGER CARD
  // =========================================================================
  function renderSuppliesLedgerCard() {
    const d = state.formData;
    const calc = AccountingCalc.calculateSuppliesLedger(d.rows || []);
    d.rows = calc.rows;

    let rowsHtml = '';
    calc.rows.forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><input type="date" data-row-idx="${idx}" data-col="date" value="${row.date || ''}"></td>
          <td><input type="text" data-row-idx="${idx}" data-col="reference" value="${row.reference || ''}"></td>
          <!-- Receipt -->
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="receiptQty" value="${row.receiptQty || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="receiptUnitCost" value="${row.receiptUnitCost || ''}"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(row.receiptTotalCost, true)}</td>
          <!-- Issue -->
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="issueQty" value="${row.issueQty || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="issueUnitCost" value="${row.issueUnitCost || ''}"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(row.issueTotalCost, true)}</td>
          <!-- Balance (Computed) -->
          <td class="right font-bold">${AccountingCalc.formatQty(row.balanceQty)}</td>
          <td class="right">${AccountingCalc.formatCurrency(row.balanceUnitCost, true)}</td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(row.balanceTotalCost)}</td>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="noOfDaysToConsume" value="${row.noOfDaysToConsume || ''}"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet" style="max-width: 980px;">
        <div class="appendix-tag">Appendix 57</div>
        <div class="form-main-title">SUPPLIES LEDGER CARD</div>

        <div style="border: 1px solid #000; padding: 6px 10px; margin-bottom: 8px;">
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Entity Name :</span>
              <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Fund Cluster :</span>
              <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}">
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Item :</span>
              <input type="text" class="field-input-underline" data-field="item" value="${d.item || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Item Code :</span>
              <input type="text" class="field-input-underline" data-field="itemCode" value="${d.itemCode || ''}">
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Description :</span>
              <input type="text" class="field-input-underline" data-field="description" value="${d.description || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Re-order Point :</span>
              <input type="text" class="field-input-underline" data-field="reorderPoint" value="${d.reorderPoint || ''}">
            </div>
          </div>
          <div class="field-line" style="width: 50%;">
            <span class="field-label">Unit of Measurement :</span>
            <input type="text" class="field-input-underline" data-field="unitOfMeasurement" value="${d.unitOfMeasurement || ''}">
          </div>
        </div>

        <table class="coa-table" style="font-size: 8.5pt;">
          <thead>
            <tr>
              <th rowspan="2" style="width: 9%;">Date</th>
              <th rowspan="2" style="width: 14%;">Reference</th>
              <th colspan="3" style="width: 21%;">Receipt</th>
              <th colspan="3" style="width: 21%;">Issue</th>
              <th colspan="3" style="width: 22%;">Balance</th>
              <th rowspan="2" style="width: 13%;">No. of Days<br>to Consume</th>
              <th rowspan="2" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th>Qty.</th>
              <th>Unit Cost</th>
              <th>Total Cost</th>
              <th>Qty.</th>
              <th>Unit Cost</th>
              <th>Total Cost</th>
              <th>Qty.</th>
              <th>Unit Cost</th>
              <th>Total Cost</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Supplies Ledger Row
        </button>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.rows, () => renderSuppliesLedgerCard());
  }

  // =========================================================================
  // 7. APPENDIX 58: STOCK CARD
  // =========================================================================
  function renderStockCard() {
    const d = state.formData;
    const calc = AccountingCalc.calculateStockCard(d.rows || []);
    d.rows = calc.rows;

    let rowsHtml = '';
    calc.rows.forEach((row, idx) => {
      rowsHtml += `
        <tr>
          <td><input type="date" data-row-idx="${idx}" data-col="date" value="${row.date || ''}"></td>
          <td><input type="text" data-row-idx="${idx}" data-col="reference" value="${row.reference || ''}"></td>
          <!-- Receipt -->
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="receiptQty" value="${row.receiptQty || ''}"></td>
          <!-- Issue -->
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="issueQty" value="${row.issueQty || ''}"></td>
          <td><input type="text" data-row-idx="${idx}" data-col="issueOffice" value="${row.issueOffice || ''}" placeholder="Receiving Office"></td>
          <!-- Balance -->
          <td class="right font-bold">${AccountingCalc.formatQty(row.balanceQty)}</td>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="noOfDaysToConsume" value="${row.noOfDaysToConsume || ''}"></td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 58</div>
        <div class="form-main-title">STOCK CARD</div>

        <div style="border: 1px solid #000; padding: 6px 10px; margin-bottom: 8px;">
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Entity Name:</span>
              <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Fund Cluster:</span>
              <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}">
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Item :</span>
              <input type="text" class="field-input-underline" data-field="item" value="${d.item || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Stock No. :</span>
              <input type="text" class="field-input-underline" data-field="stockNo" value="${d.stockNo || ''}">
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 15px; margin-bottom: 4px;">
            <div class="field-line">
              <span class="field-label">Description :</span>
              <input type="text" class="field-input-underline" data-field="description" value="${d.description || ''}">
            </div>
            <div class="field-line">
              <span class="field-label">Re-order Point :</span>
              <input type="text" class="field-input-underline" data-field="reorderPoint" value="${d.reorderPoint || ''}">
            </div>
          </div>
          <div class="field-line" style="width: 50%;">
            <span class="field-label">Unit of Measurement :</span>
            <input type="text" class="field-input-underline" data-field="unitOfMeasurement" value="${d.unitOfMeasurement || ''}">
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th rowspan="2" style="width: 12%;">Date</th>
              <th rowspan="2" style="width: 22%;">Reference</th>
              <th style="width: 12%;">Receipt</th>
              <th colspan="2" style="width: 28%;">Issue</th>
              <th style="width: 12%;">Balance</th>
              <th rowspan="2" style="width: 14%;">No. of Days<br>to Consume</th>
              <th rowspan="2" class="row-action-col screen-only"></th>
            </tr>
            <tr>
              <th>Qty.</th>
              <th style="width: 10%;">Qty.</th>
              <th style="width: 18%;">Office</th>
              <th>Qty.</th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Stock Card Row
        </button>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.rows, () => renderStockCard());
  }

  // =========================================================================
  // 8. APPENDIX 60: PURCHASE REQUEST
  // =========================================================================
  function renderPurchaseRequest() {
    const d = state.formData;
    const calc = AccountingCalc.calculatePR(d.items || []);
    d.items = calc.items;

    let rowsHtml = '';
    calc.items.forEach((item, idx) => {
      rowsHtml += `
        <tr>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="stockNo" value="${item.stockNo || ''}"></td>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="unit" value="${item.unit || ''}"></td>
          <td><textarea data-row-idx="${idx}" data-col="itemDescription">${item.itemDescription || ''}</textarea></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="quantity" value="${item.quantity || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="unitCost" value="${item.unitCost || ''}"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(item.totalCost)}</td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 60</div>
        <div class="form-main-title">PURCHASE REQUEST</div>

        <div style="border: 1px solid #000; margin-bottom: 8px;">
          <div style="display: flex; justify-content: space-between; padding: 4px 8px; border-bottom: 1px solid #000;">
            <div style="flex: 2;">
              <strong>Entity Name:</strong> <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}" style="width: 75%;">
            </div>
            <div style="flex: 1; text-align: right;">
              <strong>Fund Cluster:</strong> <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}" style="width: 60%;">
            </div>
          </div>
          <div style="display: grid; grid-template-columns: 2fr 1fr 1fr; padding: 4px 8px; border-bottom: 1px solid #000;">
            <div><strong>Office/Section :</strong> <input type="text" class="field-input-underline" data-field="officeSection" value="${d.officeSection || ''}" style="width: 65%;"></div>
            <div><strong>PR No.:</strong> <input type="text" class="field-input-underline" data-field="prNo" value="${d.prNo || ''}" style="width: 65%;"></div>
            <div><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="date" value="${d.date || ''}" style="width: 70%;"></div>
          </div>
          <div style="padding: 4px 8px;">
            <strong>Responsibility Center Code :</strong> <input type="text" class="field-input-underline" data-field="responsibilityCenterCode" value="${d.responsibilityCenterCode || ''}" style="width: 40%;">
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th style="width: 14%;">Stock/<br>Property No.</th>
              <th style="width: 10%;">Unit</th>
              <th style="width: 40%;">Item Description</th>
              <th style="width: 10%;">Quantity</th>
              <th style="width: 13%;">Unit Cost</th>
              <th style="width: 13%;">Total Cost</th>
              <th class="row-action-col screen-only"></th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="5" class="center font-bold">TOTAL ESTIMATED COST</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.grandTotal)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Requested Item
        </button>

        <div style="border: 1px solid #000; padding: 6px 8px; margin-bottom: 8px;">
          <strong>Purpose:</strong>
          <textarea data-field="purpose" style="width: 100%; border: none; font-family: inherit; font-size: 10pt; min-height: 48px; outline: none; margin-top: 4px;">${d.purpose || ''}</textarea>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #000;">
          <div style="padding: 8px 12px; border-right: 1px solid #000;">
            <div style="font-weight: bold; margin-bottom: 35px;">Requested by:</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="requestedByName" value="${d.requestedByName || ''}"><br>
              <div class="sig-sub-label">Printed Name</div>
              <input type="text" class="field-input-underline" data-field="requestedByDesignation" value="${d.requestedByDesignation || ''}" placeholder="Designation" style="text-align: center; width: 85%; margin-top: 4px;">
              <div class="sig-sub-label">Designation</div>
            </div>
          </div>
          <div style="padding: 8px 12px;">
            <div style="font-weight: bold; margin-bottom: 35px;">Approved by:</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="approvedByName" value="${d.approvedByName || ''}"><br>
              <div class="sig-sub-label">Printed Name</div>
              <input type="text" class="field-input-underline" data-field="approvedByDesignation" value="${d.approvedByDesignation || ''}" placeholder="Designation" style="text-align: center; width: 85%; margin-top: 4px;">
              <div class="sig-sub-label">Designation</div>
            </div>
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.items, () => renderPurchaseRequest());
  }

  // =========================================================================
  // 9. APPENDIX 61: PURCHASE ORDER
  // =========================================================================
  function renderPurchaseOrder() {
    const d = state.formData;
    const calc = AccountingCalc.calculatePO(d.items || []);
    d.items = calc.items;

    let rowsHtml = '';
    calc.items.forEach((item, idx) => {
      rowsHtml += `
        <tr>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="stockNo" value="${item.stockNo || ''}"></td>
          <td class="center"><input type="text" data-row-idx="${idx}" data-col="unit" value="${item.unit || ''}"></td>
          <td><textarea data-row-idx="${idx}" data-col="description">${item.description || ''}</textarea></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="quantity" value="${item.quantity || ''}"></td>
          <td class="right"><input class="num-input" type="number" step="0.01" data-row-idx="${idx}" data-col="unitCost" value="${item.unitCost || ''}"></td>
          <td class="right font-bold">${AccountingCalc.formatCurrency(item.amount)}</td>
          <td class="row-action-col screen-only"><button type="button" class="btn-del-row" data-del-idx="${idx}">&times;</button></td>
        </tr>
      `;
    });

    const html = `
      <div class="form-sheet">
        <div class="appendix-tag">Appendix 61</div>
        <div class="form-main-title">PURCHASE ORDER</div>

        <div style="text-align: center; font-weight: bold; font-size: 11pt; margin-bottom: 6px;">
          Entity Name: <input type="text" class="field-input-underline" data-field="entityName" value="${d.entityName || ''}" style="width: 50%; font-weight: bold; text-align: center;">
        </div>

        <div class="po-info-box">
          <div class="po-info-row">
            <div class="po-info-col">
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 75px;">Supplier :</span>
                <input type="text" class="field-input-underline" data-field="supplier" value="${d.supplier || ''}">
              </div>
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 75px;">Address :</span>
                <input type="text" class="field-input-underline" data-field="address" value="${d.address || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 75px;">TIN :</span>
                <input type="text" class="field-input-underline" data-field="tin" value="${d.tin || ''}">
              </div>
            </div>
            <div class="po-info-col">
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 140px;">P.O. No. :</span>
                <input type="text" class="field-input-underline" data-field="poNo" value="${d.poNo || ''}">
              </div>
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 140px;">Date :</span>
                <input type="date" class="field-input-underline" data-field="date" value="${d.date || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 140px;">Mode of Procurement :</span>
                <input type="text" class="field-input-underline" data-field="modeOfProcurement" value="${d.modeOfProcurement || ''}">
              </div>
            </div>
          </div>
          <div style="padding: 4px 8px; font-style: italic; font-size: 9.5pt; border-bottom: 1px solid #000;">
            Gentlemen: Please furnish this Office the following articles subject to the terms and conditions contained herein:
          </div>
          <div class="po-info-row">
            <div class="po-info-col">
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 120px;">Place of Delivery :</span>
                <input type="text" class="field-input-underline" data-field="placeOfDelivery" value="${d.placeOfDelivery || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 120px;">Date of Delivery :</span>
                <input type="text" class="field-input-underline" data-field="dateOfDelivery" value="${d.dateOfDelivery || ''}">
              </div>
            </div>
            <div class="po-info-col">
              <div class="field-line" style="margin-bottom: 3px;">
                <span class="field-label" style="width: 110px;">Delivery Term :</span>
                <input type="text" class="field-input-underline" data-field="deliveryTerm" value="${d.deliveryTerm || ''}">
              </div>
              <div class="field-line">
                <span class="field-label" style="width: 110px;">Payment Term :</span>
                <input type="text" class="field-input-underline" data-field="paymentTerm" value="${d.paymentTerm || ''}">
              </div>
            </div>
          </div>
        </div>

        <table class="coa-table">
          <thead>
            <tr>
              <th style="width: 14%;">Stock/<br>Property No.</th>
              <th style="width: 10%;">Unit</th>
              <th style="width: 40%;">Description</th>
              <th style="width: 10%;">Quantity</th>
              <th style="width: 13%;">Unit Cost</th>
              <th style="width: 13%;">Amount</th>
              <th class="row-action-col screen-only"></th>
            </tr>
          </thead>
          <tbody id="tableBody">
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr class="totals-row">
              <td colspan="5" class="center font-bold">TOTAL AMOUNT</td>
              <td class="amount">${AccountingCalc.formatCurrency(calc.grandTotal)}</td>
              <td class="row-action-col screen-only"></td>
            </tr>
          </tfoot>
        </table>

        <button type="button" class="btn-add-table-row screen-only" id="btnAddRow">
          <span>+</span> Add Order Line Item
        </button>

        <div class="po-words-row">
          (Total Amount in Words) &nbsp;&nbsp; <u>${calc.amountInWords}</u>
        </div>

        <div class="po-penalty-clause">
          In case of failure to make the full delivery within the time specified above, a penalty of one-tenth (1/10) of one percent for every day of delay shall be imposed on the undelivered item/s.
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #000; border-top: none;">
          <div style="padding: 8px 12px; border-right: 1px solid #000;">
            <div style="font-weight: bold; margin-bottom: 25px;">Conforme:</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="supplierConformeName" value="${d.supplierConformeName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name of Supplier</div>
              <div class="sig-date-line"><strong>Date:</strong> <input type="date" class="field-input-underline" data-field="supplierConformeDate" value="${d.supplierConformeDate || ''}"></div>
            </div>
          </div>
          <div style="padding: 8px 12px;">
            <div style="font-weight: bold; margin-bottom: 25px;">Very truly yours,</div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="authorizedOfficialName" value="${d.authorizedOfficialName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name of Authorized Official</div>
              <input type="text" class="field-input-underline" data-field="authorizedOfficialDesignation" value="${d.authorizedOfficialDesignation || ''}" style="text-align: center; width: 85%; margin-top: 3px;">
              <div class="sig-sub-label">Designation</div>
            </div>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #000; border-top: none;">
          <div style="padding: 8px 12px; border-right: 1px solid #000;">
            <div class="field-line" style="margin-bottom: 4px;">
              <span class="field-label" style="width: 110px;">Fund Cluster :</span>
              <input type="text" class="field-input-underline" data-field="fundCluster" value="${d.fundCluster || ''}">
            </div>
            <div class="field-line" style="margin-bottom: 15px;">
              <span class="field-label" style="width: 110px;">Funds Available :</span>
              <input type="text" class="field-input-underline" data-field="fundsAvailable" value="${d.fundsAvailable || ''}">
            </div>
            <div style="text-align: center;">
              <input type="text" class="sig-input-name" data-field="chiefAccountantName" value="${d.chiefAccountantName || ''}"><br>
              <div class="sig-sub-label">Signature over Printed Name of Chief Accountant / Head of Accounting Division/Unit</div>
            </div>
          </div>
          <div style="padding: 8px 12px;">
            <div class="field-line" style="margin-bottom: 6px;">
              <span class="field-label" style="width: 140px;">ORS/BURS No. :</span>
              <input type="text" class="field-input-underline" data-field="orsBursNo" value="${d.orsBursNo || ''}">
            </div>
            <div class="field-line" style="margin-bottom: 6px;">
              <span class="field-label" style="width: 140px;">Date of the ORS/BURS :</span>
              <input type="date" class="field-input-underline" data-field="orsBursDate" value="${d.orsBursDate || ''}">
            </div>
            <div class="field-line">
              <span class="field-label" style="width: 140px;">Amount :</span>
              <input type="text" class="field-input-underline" data-field="orsBursAmount" value="${d.orsBursAmount || ''}">
            </div>
          </div>
        </div>
      </div>
    `;

    DOM.formContainer.innerHTML = html;
    bindTableEvents(d.items, () => renderPurchaseOrder());
  }

  // =========================================================================
  // HELPER: TABLE ROW BINDING & EVENTS
  // =========================================================================
  function bindTableEvents(targetArray, rerenderCallback) {
    // Add Row Button
    const addBtn = DOM.formContainer.querySelector('#btnAddRow');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        const newObj = {};
        if (targetArray.length > 0) {
          Object.keys(targetArray[0]).forEach((k) => {
            newObj[k] = '';
          });
          if (newObj.stockNo !== undefined) newObj.stockNo = (targetArray.length + 1).toString();
          if (newObj.date !== undefined) newObj.date = new Date().toISOString().split('T')[0];
        }
        targetArray.push(newObj);
        state.isDirty = true;
        rerenderCallback();
      });
    }

    // Delete Row Buttons
    DOM.formContainer.querySelectorAll('[data-del-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-del-idx'), 10);
        targetArray.splice(idx, 1);
        state.isDirty = true;
        rerenderCallback();
      });
    });

    // Row input changes
    DOM.formContainer.querySelectorAll('[data-row-idx]').forEach((input) => {
      input.addEventListener('input', (e) => {
        const idx = parseInt(input.getAttribute('data-row-idx'), 10);
        const col = input.getAttribute('data-col');
        const isNum = input.classList.contains('num-input');
        targetArray[idx][col] = isNum ? AccountingCalc.parseNum(e.target.value) : e.target.value;
        state.isDirty = true;
      });

      // Recalculate on blur / change for numbers
      if (input.classList.contains('num-input')) {
        input.addEventListener('change', () => rerenderCallback());
      }
    });
  }

  // =========================================================================
  // CENTRALIZED TRANSACTION MANAGEMENT CONTROLLER (Phase 4)
  // =========================================================================
  function setupTransactionManagement() {
    if (!window.TransactionService) return;

    const txState = {
      page: 1,
      pageSize: 12,
      totalPages: 1,
      items: [],
      entries: [],
      metadata: {},
      refData: { fundSources: [], chartOfAccounts: [] }
    };

    const tbody = document.getElementById('txTableBody');
    const searchInput = document.getElementById('txSearchInput');
    const filterType = document.getElementById('txFilterType');
    const filterStatus = document.getElementById('txFilterStatus');
    const filterYear = document.getElementById('txFilterYear');
    const pageInfo = document.getElementById('txPageInfo');
    const btnPrev = document.getElementById('btnTxPrevPage');
    const btnNext = document.getElementById('btnTxNextPage');
    const btnRefresh = document.getElementById('btnRefreshTransactions');
    const btnNew = document.getElementById('btnNewTransaction');
    const modal = document.getElementById('txEntryModal');

    if (!tbody || !modal) return;

    function statusBadgeClass(status) {
      return 'status-badge status-' + String(status || 'draft').toLowerCase().replace(/\s+/g, '-');
    }

    async function loadTransactionsTable() {
      if (!AuthService.isAuthenticated()) return;
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading database transactions...</td></tr>';

      try {
        const res = await TransactionService.listTransactions({
          search: searchInput ? searchInput.value : '',
          formId: filterType ? filterType.value : '',
          status: filterStatus ? filterStatus.value : '',
          fiscalYear: filterYear ? filterYear.value : '',
          page: txState.page,
          pageSize: txState.pageSize
        });

        txState.totalPages = res.totalPages;
        if (pageInfo) {
          pageInfo.textContent = `Page ${res.page} of ${res.totalPages} (${res.totalCount} total records)`;
        }
        if (btnPrev) btnPrev.disabled = res.page <= 1;
        if (btnNext) btnNext.disabled = res.page >= res.totalPages;

        if (!res.rows || res.rows.length === 0) {
          tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748b;">No transactions found matching your filters. Click <strong>+ New Transaction</strong> to create one.</td></tr>';
          return;
        }

        const currentUser = AuthService.getCurrentUser();
        tbody.innerHTML = res.rows.map((tx) => {
          const canEdit = (tx.status === 'Draft' || tx.status === 'Rejected') &&
            (AuthService.hasRole('admin') || (currentUser && tx.created_by === currentUser.id));
          const canDelete = tx.status === 'Draft' &&
            (AuthService.hasRole('admin') || (currentUser && tx.created_by === currentUser.id));

          return `
            <tr>
              <td><strong>${escapeHtml(tx.document_no)}</strong></td>
              <td><span style="font-size:8pt; color:#475569;">${escapeHtml(tx.appendix)}</span></td>
              <td>${escapeHtml(tx.transaction_date)}</td>
              <td>${escapeHtml(tx.payee_or_supplier || '—')}</td>
              <td style="max-width:240px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(tx.description)}">${escapeHtml(tx.description)}</td>
              <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</td>
              <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
              <td style="white-space:nowrap;">
                <button class="btn btn-outline btn-tx-detail" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;" title="Inspect & Workflow">Workflow</button>
                <button class="btn btn-outline btn-tx-open-form" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;" title="Generate Official Form">Form</button>
                ${canEdit ? `<button class="btn btn-primary btn-tx-edit" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">Edit</button>` : ''}
                ${AuthService.can('create_transaction') ? `<button class="btn btn-outline btn-tx-dup" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;" title="Duplicate as Draft">Copy</button>` : ''}
                ${canDelete ? `<button class="btn btn-danger btn-tx-del" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">Del</button>` : ''}
              </td>
            </tr>
          `;
        }).join('');

        // Bind row actions
        tbody.querySelectorAll('.btn-tx-detail').forEach((b) => {
          b.addEventListener('click', () => openTxDetailModal(b.getAttribute('data-id')));
        });

        tbody.querySelectorAll('.btn-tx-open-form').forEach((b) => {
          b.addEventListener('click', async () => {
            try {
              const tx = await TransactionService.getTransactionById(b.getAttribute('data-id'));
              const mappedData = TransactionService.toFormData(tx);
              showWorkspaceMode('form');
              DOM.navItems.forEach((n) => {
                n.classList.toggle('active', n.getAttribute('data-form') === tx.form_id);
              });
              loadForm(tx.form_id, mappedData, tx);
              showToast(`Loaded ${tx.document_no} (${tx.status}) into ${tx.appendix}`, 'success');
            } catch (err) {
              alert('Error loading form: ' + err.message);
            }
          });
        });

        tbody.querySelectorAll('.btn-tx-edit').forEach((b) => {
          b.addEventListener('click', async () => {
            try {
              const tx = await TransactionService.getTransactionById(b.getAttribute('data-id'));
              openTxModal(tx);
            } catch (err) {
              alert('Error loading transaction: ' + err.message);
            }
          });
        });

        tbody.querySelectorAll('.btn-tx-dup').forEach((b) => {
          b.addEventListener('click', async () => {
            try {
              const dup = await TransactionService.duplicateTransaction(b.getAttribute('data-id'));
              showToast(`Duplicated as new Draft: ${dup.document_no}`, 'success');
              loadTransactionsTable();
            } catch (err) {
              alert('Duplicate failed: ' + err.message);
            }
          });
        });

        tbody.querySelectorAll('.btn-tx-del').forEach((b) => {
          b.addEventListener('click', async () => {
            if (!confirm('Delete this Draft transaction permanently?')) return;
            try {
              await TransactionService.deleteDraft(b.getAttribute('data-id'));
              showToast('Draft transaction deleted.', 'warning');
              loadTransactionsTable();
            } catch (err) {
              alert('Delete failed: ' + err.message);
            }
          });
        });
      } catch (err) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    window._refreshTransactionsTable = loadTransactionsTable;

    // Filter & Pagination Listeners + Active Filter Chips
    function renderTxActiveFilters() {
      const bar = document.getElementById('txActiveFilters');
      if (!bar) return;
      const chips = [];
      if (searchInput && searchInput.value.trim()) chips.push(`Search: "${escapeHtml(searchInput.value.trim())}"`);
      if (filterType && filterType.value) chips.push(`Type: ${escapeHtml(filterType.value)}`);
      if (filterStatus && filterStatus.value) chips.push(`Status: ${escapeHtml(filterStatus.value)}`);
      if (filterYear && filterYear.value) chips.push(`Year: ${escapeHtml(filterYear.value)}`);
      bar.innerHTML = chips.length
        ? `<span>Active filters:</span> ${chips.map((c) => `<span class="filter-chip">${c}</span>`).join('')}`
        : '';
    }

    [searchInput, filterType, filterStatus, filterYear].forEach((el) => {
      if (el) {
        el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
          txState.page = 1;
          renderTxActiveFilters();
          loadTransactionsTable();
        });
      }
    });
    const btnTxClear = document.getElementById('btnTxClearFilters');
    if (btnTxClear) {
      btnTxClear.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        if (filterType) filterType.value = '';
        if (filterStatus) filterStatus.value = '';
        if (filterYear) filterYear.value = '';
        txState.page = 1;
        renderTxActiveFilters();
        loadTransactionsTable();
      });
    }
    renderTxActiveFilters();
    if (btnPrev) btnPrev.addEventListener('click', () => { if (txState.page > 1) { txState.page--; loadTransactionsTable(); } });
    if (btnNext) btnNext.addEventListener('click', () => { if (txState.page < txState.totalPages) { txState.page++; loadTransactionsTable(); } });
    if (btnRefresh) btnRefresh.addEventListener('click', () => loadTransactionsTable());

    if (btnNew) {
      btnNew.addEventListener('click', () => {
        if (!AuthService.can('create_transaction')) {
          showToast('Your role does not have permission to create transactions.', 'warning');
          return;
        }
        openTxModal(null);
      });
    }

    // Modal Form Logic
    const formIdSelect = document.getElementById('txFormId');
    const itemsBody = document.getElementById('txItemsBody');
    const entriesBody = document.getElementById('txEntriesBody');
    const metaSection = document.getElementById('txMetadataSection');
    const balanceBadge = document.getElementById('txBalanceBadge');
    const totalSummary = document.getElementById('txTotalSummary');

    function renderMetadataFields(formId) {
      const m = txState.metadata || {};
      let html = '<strong style="font-size:8.5pt; color:#334155; display:block; margin-bottom:8px;">Document-Specific Details</strong><div class="tx-modal-grid" style="margin-bottom:0;">';

      if (formId === 'app32_dv') {
        html += `
          <div class="tx-field-group"><label>Mode of Payment</label>
            <select class="tx-select tx-meta" data-meta="modeOfPayment">
              <option value="mds_check" ${m.modeOfPayment === 'mds_check' ? 'selected' : ''}>MDS Check</option>
              <option value="commercial_check" ${m.modeOfPayment === 'commercial_check' ? 'selected' : ''}>Commercial Check</option>
              <option value="ada" ${m.modeOfPayment === 'ada' ? 'selected' : ''}>ADA</option>
              <option value="others" ${m.modeOfPayment === 'others' ? 'selected' : ''}>Others</option>
            </select>
          </div>
          <div class="tx-field-group"><label>TIN / Employee No.</label><input type="text" class="tx-input tx-meta" data-meta="tinEmployeeNo" value="${escapeHtml(m.tinEmployeeNo || '')}"></div>
          <div class="tx-field-group"><label>ORS / BURS No.</label><input type="text" class="tx-input tx-meta" data-meta="orsBursNo" value="${escapeHtml(m.orsBursNo || '')}"></div>
          <div class="tx-field-group"><label>Payee Address</label><input type="text" class="tx-input tx-meta" data-meta="address" value="${escapeHtml(m.address || '')}"></div>
          <div class="tx-field-group"><label>Check / Serial No.</label><input type="text" class="tx-input tx-meta" data-meta="receipt_checkAdaNo" value="${escapeHtml(m.receipt_checkAdaNo || '')}" placeholder="e.g. 1001"></div>
          <div class="tx-field-group"><label>Check Date</label><input type="date" class="tx-input tx-meta" data-meta="receipt_date" value="${escapeHtml(m.receipt_date || '')}"></div>
          <div class="tx-field-group"><label>Bank Name / Account No.</label><input type="text" class="tx-input tx-meta" data-meta="receipt_bankAccount" value="${escapeHtml(m.receipt_bankAccount || '')}" placeholder="e.g. 2452-9000-00"></div>
        `;
      } else if (formId === 'app44_lr') {
        html += `
          <div class="tx-field-group"><label>Cash Advance Amount</label><input type="number" step="0.01" class="tx-input tx-meta" data-meta="cashAdvanceAmount" value="${escapeHtml(m.cashAdvanceAmount || 0)}"></div>
          <div class="tx-field-group"><label>DV No. &amp; Date (Cash Advance)</label><input type="text" class="tx-input tx-meta" data-meta="dvNoDate" value="${escapeHtml(m.dvNoDate || '')}" placeholder="e.g. DV-2026-0003 / 2026-11-30"></div>
          <div class="tx-field-group"><label>OR No. &amp; Date (If Refunded)</label><input type="text" class="tx-input tx-meta" data-meta="orNoDate" value="${escapeHtml(m.orNoDate || '')}" placeholder="Official Receipt No."></div>
          <div class="tx-field-group"><label>Period Covered</label><input type="text" class="tx-input tx-meta" data-meta="periodCovered" value="${escapeHtml(m.periodCovered || '')}"></div>
        `;
      } else if (formId === 'app61_po') {
        html += `
          <div class="tx-field-group"><label>Mode of Procurement</label><input type="text" class="tx-input tx-meta" data-meta="modeOfProcurement" value="${escapeHtml(m.modeOfProcurement || 'NP-53.9 - Small Value Procurement')}"></div>
          <div class="tx-field-group"><label>Place of Delivery</label><input type="text" class="tx-input tx-meta" data-meta="placeOfDelivery" value="${escapeHtml(m.placeOfDelivery || '')}"></div>
          <div class="tx-field-group"><label>Delivery Term</label><input type="text" class="tx-input tx-meta" data-meta="deliveryTerm" value="${escapeHtml(m.deliveryTerm || '15 Calendar Days')}"></div>
          <div class="tx-field-group"><label>Supplier TIN</label><input type="text" class="tx-input tx-meta" data-meta="tin" value="${escapeHtml(m.tin || '')}"></div>
        `;
      } else {
        html += `<div class="tx-field-group"><label>Reference / Remarks</label><input type="text" class="tx-input tx-meta" data-meta="remarks" value="${escapeHtml(m.remarks || '')}"></div>`;
      }

      html += '</div>';
      metaSection.innerHTML = html;
      metaSection.querySelectorAll('.tx-meta').forEach((inp) => {
        inp.addEventListener('input', () => {
          txState.metadata[inp.getAttribute('data-meta')] = inp.value;
        });
      });
    }

    function updateModalTotals() {
      const formId = formIdSelect.value;
      const itemsTotal = txState.items.reduce((s, it) => s + ((parseFloat(it.quantity) || 0) * (parseFloat(it.unit_cost) || 0)), 0);
      const debitTotal = txState.entries.reduce((s, e) => s + (parseFloat(e.debit) || 0), 0);
      const creditTotal = txState.entries.reduce((s, e) => s + (parseFloat(e.credit) || 0), 0);
      const diff = Math.abs(debitTotal - creditTotal);

      if (txState.entries.length > 0) {
        if (diff < 0.005 && debitTotal > 0) {
          balanceBadge.style.color = '#047857';
          balanceBadge.textContent = `✓ Balanced: ₱ ${AccountingCalc.formatCurrency(debitTotal)}`;
        } else {
          balanceBadge.style.color = '#dc2626';
          balanceBadge.textContent = `⚠ Out of Balance (Diff: ₱ ${AccountingCalc.formatCurrency(diff)})`;
        }
      } else {
        balanceBadge.textContent = '';
      }

      const displayTotal = (formId === 'app36_jev' || formId === 'app5_gl' || formId === 'app6_sl') ? debitTotal : itemsTotal;
      totalSummary.textContent = `Total: ₱ ${AccountingCalc.formatCurrency(displayTotal)}`;
    }

    function renderModalItems() {
      itemsBody.innerHTML = txState.items.map((it, idx) => {
        const lineTotal = (parseFloat(it.quantity) || 0) * (parseFloat(it.unit_cost) || 0);
        return `
          <tr>
            <td><input type="text" value="${escapeHtml(it.unit || 'pc')}" data-i="${idx}" data-k="unit"></td>
            <td><input type="text" value="${escapeHtml(it.description || '')}" data-i="${idx}" data-k="description" placeholder="Item / Particulars"></td>
            <td><input type="number" step="0.01" min="0" value="${it.quantity ?? 1}" data-i="${idx}" data-k="quantity"></td>
            <td><input type="number" step="0.01" min="0" value="${it.unit_cost ?? 0}" data-i="${idx}" data-k="unit_cost"></td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(lineTotal)}</td>
            <td style="text-align:center;"><button type="button" class="btn-del-row" data-del-item="${idx}">&times;</button></td>
          </tr>
        `;
      }).join('');

      itemsBody.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => {
          const i = parseInt(inp.getAttribute('data-i'), 10);
          const k = inp.getAttribute('data-k');
          txState.items[i][k] = inp.type === 'number' ? (parseFloat(inp.value) || 0) : inp.value;
          updateModalTotals();
        });
        if (inp.type === 'number') inp.addEventListener('change', renderModalItems);
      });

      itemsBody.querySelectorAll('[data-del-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          txState.items.splice(parseInt(btn.getAttribute('data-del-item'), 10), 1);
          renderModalItems();
          updateModalTotals();
        });
      });
    }

    function renderModalEntries() {
      const coaOptions = txState.refData.chartOfAccounts.map(
        (a) => `<option value="${escapeHtml(a.uacs_code)}">${escapeHtml(a.uacs_code)} — ${escapeHtml(a.account_title)}</option>`
      ).join('');

      entriesBody.innerHTML = txState.entries.map((en, idx) => `
        <tr>
          <td>
            <select data-ei="${idx}" data-ek="uacs_pick">
              <option value="">-- Select UACS --</option>
              ${coaOptions}
            </select>
            <input type="text" value="${escapeHtml(en.uacs_code || '')}" data-ei="${idx}" data-ek="uacs_code" placeholder="UACS Code" style="margin-top:3px;">
          </td>
          <td><input type="text" value="${escapeHtml(en.account_title || '')}" data-ei="${idx}" data-ek="account_title" placeholder="Account Title"></td>
          <td><input type="text" value="${escapeHtml(en.sl_code || '')}" data-ei="${idx}" data-ek="sl_code" placeholder="e.g. SL-001"></td>
          <td><input type="number" step="0.01" min="0" value="${en.debit ?? 0}" data-ei="${idx}" data-ek="debit"></td>
          <td><input type="number" step="0.01" min="0" value="${en.credit ?? 0}" data-ei="${idx}" data-ek="credit"></td>
          <td style="text-align:center;"><button type="button" class="btn-del-row" data-del-entry="${idx}">&times;</button></td>
        </tr>
      `).join('');

      entriesBody.querySelectorAll('select[data-ek="uacs_pick"]').forEach((sel) => {
        const i = parseInt(sel.getAttribute('data-ei'), 10);
        sel.value = txState.entries[i].uacs_code || '';
        sel.addEventListener('change', () => {
          const found = txState.refData.chartOfAccounts.find((a) => a.uacs_code === sel.value);
          if (found) {
            txState.entries[i].uacs_code = found.uacs_code;
            txState.entries[i].account_title = found.account_title;
            txState.entries[i].account_id = found.id;
            renderModalEntries();
          }
        });
      });

      entriesBody.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => {
          const i = parseInt(inp.getAttribute('data-ei'), 10);
          const k = inp.getAttribute('data-ek');
          txState.entries[i][k] = inp.type === 'number' ? (parseFloat(inp.value) || 0) : inp.value;
          updateModalTotals();
        });
      });

      entriesBody.querySelectorAll('[data-del-entry]').forEach((btn) => {
        btn.addEventListener('click', () => {
          txState.entries.splice(parseInt(btn.getAttribute('data-del-entry'), 10), 1);
          renderModalEntries();
          updateModalTotals();
        });
      });
    }

    async function openTxModal(existingTx) {
      txState.refData = await TransactionService.getReferenceData().catch(() => ({ fundSources: [], chartOfAccounts: [] }));
      const user = AuthService.getCurrentUser() || {};

      document.getElementById('txEditId').value = existingTx ? existingTx.id : '';
      document.getElementById('txModalTitle').textContent = existingTx
        ? `Edit ${existingTx.document_no} (${existingTx.status})`
        : 'New Accounting Transaction';

      formIdSelect.value = existingTx ? existingTx.form_id : 'app32_dv';
      formIdSelect.disabled = !!existingTx;
      document.getElementById('txDocumentNo').value = existingTx ? existingTx.document_no : '';
      document.getElementById('txDocumentNo').disabled = !!existingTx;
      document.getElementById('txDate').value = existingTx ? existingTx.transaction_date : new Date().toISOString().split('T')[0];
      document.getElementById('txFiscalYear').value = existingTx ? existingTx.fiscal_year : new Date().getFullYear();
      document.getElementById('txEntityName').value = existingTx ? existingTx.entity_name : (user.agency || 'Bataan Peninsula State University');
      document.getElementById('txFundCluster').value = existingTx ? existingTx.fund_cluster : '01 - Regular Agency Fund';
      document.getElementById('txDepartment').value = existingTx ? (existingTx.department_office || '') : (user.department || '');
      document.getElementById('txRespCenter').value = existingTx ? (existingTx.responsibility_center || '') : '';
      document.getElementById('txPayee').value = existingTx ? (existingTx.payee_or_supplier || '') : '';
      document.getElementById('txDescription').value = existingTx ? existingTx.description : '';

      txState.metadata = existingTx && existingTx.metadata ? JSON.parse(JSON.stringify(existingTx.metadata)) : {};
      txState.items = existingTx && existingTx.items && existingTx.items.length
        ? JSON.parse(JSON.stringify(existingTx.items))
        : [{ unit: 'lot', description: '', quantity: 1, unit_cost: 0 }];
      txState.entries = existingTx && existingTx.accounting_entries && existingTx.accounting_entries.length
        ? JSON.parse(JSON.stringify(existingTx.accounting_entries))
        : [];

      renderMetadataFields(formIdSelect.value);
      renderModalItems();
      renderModalEntries();
      updateModalTotals();
      modal.classList.add('open');
    }

    formIdSelect.addEventListener('change', () => renderMetadataFields(formIdSelect.value));
    document.getElementById('btnTxAddItem').addEventListener('click', () => {
      txState.items.push({ unit: 'pc', description: '', quantity: 1, unit_cost: 0 });
      renderModalItems();
    });
    document.getElementById('btnTxAddEntry').addEventListener('click', () => {
      txState.entries.push({ uacs_code: '', account_title: '', debit: 0, credit: 0 });
      renderModalEntries();
    });

    async function saveModalTransaction(mode = 'draft') {
      const btnDraft = document.getElementById('btnTxSaveDraft');
      const btnSubmit = document.getElementById('btnTxSaveAndSubmit');
      const btnForm = document.getElementById('btnTxSaveAndForm');
      const editId = document.getElementById('txEditId').value;
      const fundClusterVal = document.getElementById('txFundCluster').value;
      const matchedFund = (txState.refData.fundSources || []).find((f) => f.fund_cluster_name === fundClusterVal);

      const payload = {
        form_id: formIdSelect.value,
        document_no: document.getElementById('txDocumentNo').value,
        transaction_date: document.getElementById('txDate').value,
        fiscal_year: document.getElementById('txFiscalYear').value,
        entity_name: document.getElementById('txEntityName').value,
        fund_source_id: matchedFund ? matchedFund.id : null,
        fund_cluster: fundClusterVal,
        department_office: document.getElementById('txDepartment').value,
        responsibility_center: document.getElementById('txRespCenter').value,
        payee_or_supplier: document.getElementById('txPayee').value,
        description: document.getElementById('txDescription').value,
        metadata: txState.metadata,
        items: txState.items.filter((i) => (i.description && i.description.trim()) || AccountingCalc.parseNum(i.unit_cost) > 0),
        accounting_entries: txState.entries
          .filter((e) => (e.account_title && e.account_title.trim()) || AccountingCalc.parseNum(e.debit) > 0 || AccountingCalc.parseNum(e.credit) > 0)
          .map((e) => ({
            ...e,
            account_of: e.account_of || document.getElementById('txPayee').value.trim() || ''
          }))
      };
      payload.total_amount = TransactionService.computeTotalAmount(payload);

      try {
        if (btnDraft) btnDraft.disabled = true;
        if (btnSubmit) btnSubmit.disabled = true;
        if (btnForm) btnForm.disabled = true;

        let saved = editId
          ? await TransactionService.updateTransaction(editId, payload)
          : await TransactionService.createTransaction(payload);

        if (mode === 'submit') {
          saved = await TransactionService.submitTransaction(saved.id, 'Submitted for review and approval');
          showToast(`Transaction ${saved.document_no} saved and submitted to Approval Center!`, 'success');
        } else {
          showToast(`Transaction ${saved.document_no} saved to Supabase!`, 'success');
        }

        modal.classList.remove('open');
        loadTransactionsTable();
        if (window._refreshApprovalsQueue) window._refreshApprovalsQueue();
        if (window._refreshDashboard) window._refreshDashboard();

        if (mode === 'form') {
          const mappedData = TransactionService.toFormData(saved);
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.toggle('active', n.getAttribute('data-form') === saved.form_id));
          state.isDirty = false;
          state.lastDbSyncAt = new Date().toLocaleTimeString();
          loadForm(saved.form_id, mappedData, saved);
        }
      } catch (err) {
        alert('Validation / Save Error:\n' + err.message);
      } finally {
        if (btnDraft) btnDraft.disabled = false;
        if (btnSubmit) btnSubmit.disabled = false;
        if (btnForm) btnForm.disabled = false;
      }
    }

    document.getElementById('btnTxSaveDraft').addEventListener('click', () => saveModalTransaction('draft'));
    const btnSaveSubmit = document.getElementById('btnTxSaveAndSubmit');
    if (btnSaveSubmit) btnSaveSubmit.addEventListener('click', () => saveModalTransaction('submit'));
    document.getElementById('btnTxSaveAndForm').addEventListener('click', () => saveModalTransaction('form'));

    // =========================================================================
    // TRANSACTION DETAIL & WORKFLOW ACTION MODAL (Phase 5)
    // =========================================================================
    const detailModal = document.getElementById('txDetailModal');
    const detailTitle = document.getElementById('txDetailTitle');
    const detailBody = document.getElementById('txDetailBody');
    const workflowActionsDiv = document.getElementById('txWorkflowActions');

    async function openTxDetailModal(txId) {
      if (!detailModal || !detailBody) return;
      detailBody.innerHTML = '<p style="text-align:center; padding:24px; color:#64748b;">Loading transaction details...</p>';
      workflowActionsDiv.innerHTML = '';
      detailModal.classList.add('open');

      try {
        const tx = await TransactionService.getTransactionById(txId);
        detailTitle.textContent = `${tx.document_no} — ${tx.appendix}`;

        const debitSum = (tx.accounting_entries || []).reduce((s, e) => s + (parseFloat(e.debit) || 0), 0);
        const creditSum = (tx.accounting_entries || []).reduce((s, e) => s + (parseFloat(e.credit) || 0), 0);
        const isBal = Math.abs(debitSum - creditSum) < 0.005;

        let html = `
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:10px; background:#f8fafc; padding:12px; border-radius:6px; border:1px solid #e2e8f0; margin-bottom:14px; font-size:8.5pt;">
            <div><strong>Status:</strong> <span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></div>
            <div><strong>Date:</strong> ${escapeHtml(tx.transaction_date)} (FY ${tx.fiscal_year})</div>
            <div><strong>Total Amount:</strong> ₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</div>
            <div><strong>Entity:</strong> ${escapeHtml(tx.entity_name)}</div>
            <div><strong>Fund Cluster:</strong> ${escapeHtml(tx.fund_cluster)}</div>
            <div><strong>Payee / Supplier:</strong> ${escapeHtml(tx.payee_or_supplier || '—')}</div>
            <div style="grid-column: 1 / -1;"><strong>Description:</strong> ${escapeHtml(tx.description)}</div>
            ${tx.rejection_reason ? `<div style="grid-column:1/-1; color:#b91c1c;"><strong>Rejection Reason:</strong> ${escapeHtml(tx.rejection_reason)}</div>` : ''}
            ${tx.cancellation_reason ? `<div style="grid-column:1/-1; color:#475569;"><strong>Cancellation Reason:</strong> ${escapeHtml(tx.cancellation_reason)}</div>` : ''}
          </div>
        `;

        if (tx.items && tx.items.length > 0) {
          html += `
            <h4 style="margin:10px 0 6px; font-size:9pt;">Line Items (${tx.items.length})</h4>
            <table class="tx-subtable" style="margin-bottom:14px;">
              <thead><tr><th>Unit</th><th>Description</th><th style="text-align:right;">Qty</th><th style="text-align:right;">Unit Cost</th><th style="text-align:right;">Total</th></tr></thead>
              <tbody>
                ${tx.items.map((it) => `
                  <tr>
                    <td>${escapeHtml(it.unit)}</td>
                    <td>${escapeHtml(it.description)}</td>
                    <td style="text-align:right;">${AccountingCalc.formatQty(it.quantity)}</td>
                    <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(it.unit_cost)}</td>
                    <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(it.total_amount)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
        }

        if (tx.accounting_entries && tx.accounting_entries.length > 0) {
          html += `
            <h4 style="margin:10px 0 6px; font-size:9pt;">
              Accounting Entries
              <span style="margin-left:8px; color:${isBal ? '#047857' : '#dc2626'};">
                ${isBal ? '✓ Balanced' : '⚠ Out of Balance'} (Dr: ₱ ${AccountingCalc.formatCurrency(debitSum)} / Cr: ₱ ${AccountingCalc.formatCurrency(creditSum)})
              </span>
            </h4>
            <table class="tx-subtable" style="margin-bottom:14px;">
              <thead><tr><th>UACS Code</th><th>Account Title</th><th style="text-align:right;">Debit</th><th style="text-align:right;">Credit</th></tr></thead>
              <tbody>
                ${tx.accounting_entries.map((en) => `
                  <tr>
                    <td>${escapeHtml(en.uacs_code || '—')}</td>
                    <td>${escapeHtml(en.account_title)}</td>
                    <td style="text-align:right;">${en.debit > 0 ? '₱ ' + AccountingCalc.formatCurrency(en.debit) : '—'}</td>
                    <td style="text-align:right;">${en.credit > 0 ? '₱ ' + AccountingCalc.formatCurrency(en.credit) : '—'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
        }

        html += `<h4 style="margin:10px 0 6px; font-size:9pt;">Supporting Documents (${(tx.attachments || []).length})</h4>`;
        if (AuthService.can('upload_attachment')) {
          html += `
            <div style="display:flex; gap:8px; align-items:center; margin-bottom:8px;">
              <input type="file" id="txAttachFileInput" accept=".pdf,.png,.jpg,.jpeg,.webp" style="font-size:8pt;">
              <button type="button" class="btn btn-primary" id="btnTxUploadAttach" style="padding:4px 10px; font-size:8pt;">Upload Document</button>
            </div>
          `;
        }
        if (!tx.attachments || tx.attachments.length === 0) {
          html += `<p style="font-size:8.5pt; color:#64748b; margin-bottom:12px;">No supporting documents attached.</p>`;
        } else {
          html += `
            <table class="tx-subtable" style="margin-bottom:14px;">
              <thead><tr><th>File Name</th><th>Type</th><th>Size</th><th>Uploaded</th><th>Action</th></tr></thead>
              <tbody>
                ${tx.attachments.map((att) => `
                  <tr>
                    <td>${escapeHtml(att.file_name)}</td>
                    <td>${escapeHtml(att.mime_type)}</td>
                    <td>${(att.file_size / 1024).toFixed(1)} KB</td>
                    <td>${new Date(att.uploaded_at).toLocaleString()}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-outline btn-att-dl" data-att-id="${att.id}" style="padding:2px 8px; font-size:7.5pt;">Preview / Download</button>
                      ${AuthService.hasRole('admin') || (AuthService.getCurrentUser() && att.uploaded_by === AuthService.getCurrentUser().id)
                        ? `<button type="button" class="btn btn-danger btn-att-del" data-att-id="${att.id}" style="padding:2px 8px; font-size:7.5pt;">Del</button>`
                        : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
        }

        html += `<h4 style="margin:10px 0 6px; font-size:9pt;">Workflow &amp; Approval History</h4>`;
        if (!tx.approvals || tx.approvals.length === 0) {
          html += `<p style="font-size:8.5pt; color:#64748b;">No workflow transitions recorded yet (Draft).</p>`;
        } else {
          html += `
            <table class="tx-subtable">
              <thead><tr><th>Timestamp</th><th>Action</th><th>Transition</th><th>Role</th><th>Remarks</th></tr></thead>
              <tbody>
                ${tx.approvals.map((ap) => `
                  <tr>
                    <td>${new Date(ap.acted_at).toLocaleString()}</td>
                    <td><strong>${escapeHtml(ap.action.toUpperCase())}</strong></td>
                    <td>${escapeHtml(ap.from_status)} &rarr; ${escapeHtml(ap.to_status)}</td>
                    <td>${escapeHtml(AuthService.getRoleLabel(ap.role_at_action))}</td>
                    <td>${escapeHtml(ap.remarks || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          `;
        }

        // Render Posting Officer Pre-Check Panel when Approved
        if (tx.status === 'Approved' && AuthService.can('post_transaction')) {
          let periodOpen = true;
          let periodName = 'Current Period';
          try {
            const periods = await TransactionService.listAccountingPeriods();
            const match = periods.find((p) => tx.transaction_date >= p.start_date && tx.transaction_date <= p.end_date);
            if (match) {
              periodOpen = !match.is_closed;
              periodName = match.period_name;
            }
          } catch (e) { /* handled at RPC boundary */ }

          const needsBalance = tx.form_id === 'app32_dv' || tx.form_id === 'app36_jev';
          const balOk = !needsBalance || (debitSum > 0 && isBal);

          html += `
            <div class="precheck-box">
              <strong>Posting Officer Pre-Check</strong>
              <div class="precheck-item precheck-pass">✓ Status is Approved</div>
              <div class="precheck-item ${periodOpen ? 'precheck-pass' : 'precheck-fail'}">${periodOpen ? '✓' : '✗'} Accounting Period (${escapeHtml(periodName)}): ${periodOpen ? 'Open' : 'Closed (Posting Blocked)'}</div>
              ${needsBalance ? `<div class="precheck-item ${balOk ? 'precheck-pass' : 'precheck-fail'}">${balOk ? '✓' : '✗'} Debit / Credit Balance: ${balOk ? 'Balanced' : 'Unbalanced or Zero'}</div>` : ''}
            </div>
          `;
        }

        detailBody.innerHTML = html;

        // Bind attachment upload/download/delete
        const btnUploadAtt = document.getElementById('btnTxUploadAttach');
        const fileInputAtt = document.getElementById('txAttachFileInput');
        if (btnUploadAtt && fileInputAtt) {
          btnUploadAtt.addEventListener('click', async () => {
            const file = fileInputAtt.files[0];
            if (!file) {
              showToast('Please select a PDF or image file first.', 'warning');
              return;
            }
            try {
              btnUploadAtt.disabled = true;
              btnUploadAtt.textContent = 'Uploading...';
              await TransactionService.uploadAttachment(tx.id, file);
              showToast(`Attached ${file.name}`, 'success');
              await openTxDetailModal(tx.id);
            } catch (err) {
              alert('Upload Error: ' + err.message);
              btnUploadAtt.disabled = false;
              btnUploadAtt.textContent = 'Upload Document';
            }
          });
        }

        detailBody.querySelectorAll('.btn-att-dl').forEach((b) => {
          b.addEventListener('click', async () => {
            const att = (tx.attachments || []).find((a) => a.id === b.getAttribute('data-att-id'));
            if (!att) return;
            try {
              await TransactionService.downloadAttachment(att);
            } catch (err) {
              alert('Download Error: ' + err.message);
            }
          });
        });

        detailBody.querySelectorAll('.btn-att-del').forEach((b) => {
          b.addEventListener('click', async () => {
            const att = (tx.attachments || []).find((a) => a.id === b.getAttribute('data-att-id'));
            if (!att || !confirm(`Delete attachment "${att.file_name}"?`)) return;
            try {
              await TransactionService.deleteAttachment(att);
              showToast('Attachment deleted.', 'warning');
              await openTxDetailModal(tx.id);
            } catch (err) {
              alert('Delete Error: ' + err.message);
            }
          });
        });

        // Render permitted workflow action buttons
        const actions = TransactionService.getAvailableActions(tx);
        workflowActionsDiv.innerHTML = actions.map((a) =>
          `<button class="btn ${a.btnClass} btn-wf-action" data-action="${a.action}">${escapeHtml(a.label)}</button>`
        ).join('');

        workflowActionsDiv.querySelectorAll('.btn-wf-action').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const act = btn.getAttribute('data-action');
            try {
              if (act === 'submit') {
                const c = await openConfirmDialog({
                  title: 'Submit Transaction',
                  message: `Submit ${tx.document_no} for review?`,
                  okLabel: 'Submit',
                  okClass: 'btn-primary'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.submitTransaction(tx.id);
              } else if (act === 'review') {
                const c = await openConfirmDialog({
                  title: 'Mark Under Review',
                  message: `Record review for ${tx.document_no}:`,
                  requireReason: true,
                  reasonRequired: false,
                  defaultReason: 'Reviewed and verified',
                  okLabel: 'Mark Under Review',
                  okClass: 'btn-warning'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.reviewTransaction(tx.id, c.reason || 'Reviewed and verified');
              } else if (act === 'approve') {
                const c = await openConfirmDialog({
                  title: 'Approve Transaction',
                  message: `Approve ${tx.document_no}?`,
                  okLabel: 'Approve',
                  okClass: 'btn-success'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.approveTransaction(tx.id);
              } else if (act === 'reject') {
                const c = await openConfirmDialog({
                  title: 'Reject Transaction',
                  message: `Return ${tx.document_no} for correction. A rejection reason is required:`,
                  requireReason: true,
                  reasonRequired: true,
                  okLabel: 'Reject',
                  okClass: 'btn-danger'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.rejectTransaction(tx.id, c.reason);
              } else if (act === 'post') {
                const c = await openConfirmDialog({
                  title: 'Post to Accounting Ledgers',
                  message: `Post ${tx.document_no} permanently to General & Subsidiary Ledgers? Posted entries cannot be edited.`,
                  okLabel: 'Post to Ledgers',
                  okClass: 'btn-success'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.postTransaction(tx.id);
              } else if (act === 'cancel') {
                const c = await openConfirmDialog({
                  title: 'Cancel Transaction',
                  message: `Cancel ${tx.document_no}? Original record and history will be preserved.`,
                  requireReason: true,
                  reasonRequired: false,
                  okLabel: 'Cancel Transaction',
                  okClass: 'btn-danger'
                });
                if (!c.confirmed) return;
                btn.disabled = true;
                await TransactionService.cancelTransaction(tx.id, c.reason);
              }

              showToast(`Workflow action "${act}" completed on ${tx.document_no}!`, 'success');
              await openTxDetailModal(tx.id);
              loadTransactionsTable();
              if (window._refreshApprovalsQueue) window._refreshApprovalsQueue();
              if (window._refreshDashboard) window._refreshDashboard();
              if (window._refreshGLView) window._refreshGLView();
              if (window._refreshSLView) window._refreshSLView();
            } catch (err) {
              btn.disabled = false;
              showToast('Workflow Error: ' + err.message, 'warning');
            }
          });
        });
      } catch (err) {
        detailBody.innerHTML = `<p style="color:#dc2626;">Error: ${escapeHtml(err.message)}</p>`;
      }
    }

    // =========================================================================
    // APPROVAL CENTER QUEUE (Phase 5)
    // =========================================================================
    const approvalsTbody = document.getElementById('approvalsTableBody');
    const approvalQueueFilter = document.getElementById('approvalQueueFilter');
    const btnRefreshApprovals = document.getElementById('btnRefreshApprovals');
    const pendingBadge = document.getElementById('approvalsPendingBadge');

    async function loadApprovalsQueue() {
      if (!approvalsTbody || !AuthService.isAuthenticated()) return;
      approvalsTbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading approval queue...</td></tr>';

      try {
        const filterVal = approvalQueueFilter ? approvalQueueFilter.value : 'all_workflow';
        let rows = [];

        if (filterVal === 'all_workflow') {
          const res = await TransactionService.listTransactions({
            status: 'in.(Draft,Submitted,Under Review,Approved,Rejected)',
            pageSize: 100
          });
          rows = res.rows;
          const pendingCount = rows.filter((r) => r.status === 'Submitted' || r.status === 'Under Review' || r.status === 'Approved').length;
          if (pendingBadge) pendingBadge.textContent = String(pendingCount);
        } else if (filterVal === 'pending') {
          const res = await TransactionService.listTransactions({
            status: 'in.(Submitted,Under Review,Approved)',
            pageSize: 100
          });
          rows = res.rows;
          if (pendingBadge) pendingBadge.textContent = String(rows.length);
        } else {
          const res = await TransactionService.listTransactions({ status: filterVal, pageSize: 50 });
          rows = res.rows;
        }

        if (rows.length === 0) {
          approvalsTbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748b;">No transactions in this queue. <strong>Draft</strong> transactions appear under <em>Drafts (Ready to Submit)</em> or in <strong>Transactions &rarr; Workflow &rarr; Submit for Review</strong>.</td></tr>';
          return;
        }

        approvalsTbody.innerHTML = rows.map((tx) => `
          <tr>
            <td><strong>${escapeHtml(tx.document_no)}</strong></td>
            <td><span style="font-size:8pt; color:#475569;">${escapeHtml(tx.appendix)}</span></td>
            <td>${escapeHtml(tx.transaction_date)}</td>
            <td>${escapeHtml(tx.payee_or_supplier || tx.entity_name)}</td>
            <td style="max-width:220px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(tx.description)}</td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</td>
            <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
            <td><button class="btn btn-primary btn-app-inspect" data-id="${tx.id}" style="padding:3px 10px; font-size:8pt;">Review &amp; Act</button></td>
          </tr>
        `).join('');

        approvalsTbody.querySelectorAll('.btn-app-inspect').forEach((b) => {
          b.addEventListener('click', () => openTxDetailModal(b.getAttribute('data-id')));
        });
      } catch (err) {
        approvalsTbody.innerHTML = `
          <tr>
            <td colspan="8" style="text-align:center; padding:28px; color:#b91c1c;">
              <div style="font-weight:700; margin-bottom:6px;">${escapeHtml(err.message)}</div>
              <button type="button" class="btn btn-outline btn-retry-approvals" style="padding:4px 12px; font-size:8pt;">Retry Connection</button>
            </td>
          </tr>
        `;
        const retryBtn = approvalsTbody.querySelector('.btn-retry-approvals');
        if (retryBtn) {
          retryBtn.addEventListener('click', async () => {
            await SupabaseService.checkConnection();
            loadApprovalsQueue();
          });
        }
      }
    }

    window._refreshApprovalsQueue = loadApprovalsQueue;
    if (approvalQueueFilter) approvalQueueFilter.addEventListener('change', loadApprovalsQueue);
    if (btnRefreshApprovals) btnRefreshApprovals.addEventListener('click', loadApprovalsQueue);

    // =========================================================================
    // POSTED GENERAL LEDGER, SUBSIDIARY LEDGER & INVENTORY ENGINE (Phase 6)
    // =========================================================================
    const glBody = document.getElementById('glTableBody');
    const glFilterUacs = document.getElementById('glFilterUacs');
    const glFilterFund = document.getElementById('glFilterFund');
    const glDateFrom = document.getElementById('glDateFrom');
    const glDateTo = document.getElementById('glDateTo');
    let lastGLData = null;

    async function loadGLView() {
      if (!glBody || !AuthService.isAuthenticated()) return;
      glBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading posted General Ledger entries...</td></tr>';

      try {
        const ref = await TransactionService.getReferenceData();
        if (glFilterUacs && glFilterUacs.options.length <= 1) {
          ref.chartOfAccounts.forEach((a) => {
            const opt = document.createElement('option');
            opt.value = a.uacs_code;
            opt.textContent = `${a.uacs_code} — ${a.account_title}`;
            glFilterUacs.appendChild(opt);
          });
        }

        const gl = await TransactionService.getGeneralLedger({
          uacsCode: glFilterUacs ? glFilterUacs.value : '',
          fundCluster: glFilterFund ? glFilterFund.value : '',
          dateFrom: glDateFrom ? glDateFrom.value : '',
          dateTo: glDateTo ? glDateTo.value : ''
        });
        lastGLData = gl;

        if (!gl.rows || gl.rows.length === 0) {
          const fallback = await TransactionService.buildGLFormFromDashboard({
            uacsCode: glFilterUacs ? glFilterUacs.value : ''
          });
          const fbRows = (fallback.formData && fallback.formData.rows || []).filter((r) => r.debit > 0 || r.credit > 0 || r.ref);
          if (fbRows.length === 0) {
            glBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748b;">No General Ledger entries found. Create a transaction with accounting entries, then Approve and Post it in Approval Center.</td></tr>';
            return;
          }
          const calc = AccountingCalc.calculateLedger(fbRows, 'debit');
          glBody.innerHTML = `
            <tr><td colspan="8" style="background:#fef3c7; color:#92400e; padding:8px 12px; font-size:8.5pt; font-weight:600;">Showing entries from your Dashboard transactions (${escapeHtml(String(fbRows.length))} line(s)). Approve &amp; Post in Approval Center to finalize into Posted GL.</td></tr>
          ` + calc.rows.map((r) => `
            <tr>
              <td>${escapeHtml(r.date)}</td>
              <td><strong>${escapeHtml(r.uacs || fallback.formData.uacsObjectCode || '—')}</strong></td>
              <td>${escapeHtml(r.accountTitle || fallback.formData.accountTitle || '—')}</td>
              <td>${escapeHtml(r.ref)}</td>
              <td>${escapeHtml(r.particulars)}</td>
              <td style="text-align:right;">${r.debit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.debit) : '—'}</td>
              <td style="text-align:right;">${r.credit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.credit) : '—'}</td>
              <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(r.balance)}</td>
            </tr>
          `).join('') + `
            <tr style="background:#f8fafc; font-weight:700;">
              <td colspan="5" style="text-align:right;">TOTALS (UNPOSTED):</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.finalBalance)}</td>
            </tr>
          `;
          return;
        }

        glBody.innerHTML = gl.rows.map((r) => `
          <tr>
            <td>${escapeHtml(r.entry_date)}</td>
            <td><strong>${escapeHtml(r.uacs_code)}</strong></td>
            <td>${escapeHtml(r.account_title)}</td>
            <td>${escapeHtml(r.reference_no)}</td>
            <td>${escapeHtml(r.particulars)}</td>
            <td style="text-align:right;">${r.debit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.debit) : '—'}</td>
            <td style="text-align:right;">${r.credit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.credit) : '—'}</td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(r.computed_balance)}</td>
          </tr>
        `).join('') + `
          <tr style="background:#f8fafc; font-weight:700;">
            <td colspan="5" style="text-align:right;">TOTALS:</td>
            <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(gl.totalDebit)}</td>
            <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(gl.totalCredit)}</td>
            <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(gl.finalBalance)}</td>
          </tr>
        `;
      } catch (err) {
        glBody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    window._refreshGLView = loadGLView;
    [glFilterUacs, glFilterFund, glDateFrom, glDateTo].forEach((el) => {
      if (el) el.addEventListener('change', loadGLView);
    });
    const btnRefreshGL = document.getElementById('btnRefreshGL');
    if (btnRefreshGL) btnRefreshGL.addEventListener('click', loadGLView);

    const btnOpenManualGL = document.getElementById('btnOpenManualGL');
    if (btnOpenManualGL) {
      btnOpenManualGL.addEventListener('click', () => {
        showWorkspaceMode('form');
        DOM.navItems.forEach((n) => n.classList.toggle('active', n.getAttribute('data-form') === 'app5_gl'));
        loadForm('app5_gl', null, null);
        showToast('Opened Manual Paper General Ledger (Appendix 5)', 'info');
      });
    }

    const btnGenApp5 = document.getElementById('btnGenerateApp5FromGL');
    if (btnGenApp5) {
      btnGenApp5.addEventListener('click', async () => {
        try {
          const uacs = glFilterUacs ? glFilterUacs.value : '';
          const built = await TransactionService.buildGLFormFromDashboard({ uacsCode: uacs });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app5_gl', built.formData, {
            isGeneratedSummary: true,
            document_no: `GL (${built.count} entries)`,
            status: built.source === 'posted' ? 'Posted' : 'Dashboard'
          });
          showToast(
            built.source === 'posted'
              ? `Generated Appendix 5 (General Ledger) from ${built.count} Posted GL entries!`
              : `Generated Appendix 5 (General Ledger) from ${built.count} Dashboard accounting entries!`,
            'success'
          );
        } catch (err) {
          showToast('GL Generation Error: ' + err.message, 'warning');
        }
      });
    }

    // Subsidiary Ledger View
    const slBody = document.getElementById('slTableBody');
    const slFilterCode = document.getElementById('slFilterCode');
    const slFilterGlCode = document.getElementById('slFilterGlCode');
    const slDateFrom = document.getElementById('slDateFrom');
    const slDateTo = document.getElementById('slDateTo');
    let lastSLData = null;

    async function loadSLView() {
      if (!slBody || !AuthService.isAuthenticated()) return;
      slBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:#64748b;">Loading posted Subsidiary Ledger entries...</td></tr>';

      try {
        const sl = await TransactionService.getSubsidiaryLedger({
          slCode: slFilterCode ? slFilterCode.value : '',
          glCode: slFilterGlCode ? slFilterGlCode.value : '',
          dateFrom: slDateFrom ? slDateFrom.value : '',
          dateTo: slDateTo ? slDateTo.value : ''
        });
        lastSLData = sl;

        if (!sl.rows || sl.rows.length === 0) {
          const fallback = await TransactionService.buildSLFormFromDashboard({
            slCode: slFilterCode ? slFilterCode.value : '',
            glCode: slFilterGlCode ? slFilterGlCode.value : ''
          });
          const fbRows = (fallback.formData && fallback.formData.rows || []).filter((r) => r.debit > 0 || r.credit > 0 || r.ref);
          if (fbRows.length === 0) {
            slBody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:32px; color:#64748b;">No Subsidiary Ledger entries found in database.</td></tr>';
            return;
          }
          const calc = AccountingCalc.calculateLedger(fbRows, 'debit');
          slBody.innerHTML = `
            <tr><td colspan="8" style="background:#fef3c7; color:#92400e; padding:8px 12px; font-size:8.5pt; font-weight:600;">Subsidiary Breakdown by Payee / SL Code (reconciles to GL Control Accounts). Approve &amp; Post in Approval Center to finalize into Posted SL.</td></tr>
          ` + calc.rows.map((r) => `
            <tr>
              <td>${escapeHtml(r.date)}</td>
              <td><strong>${escapeHtml(r.slCode || fallback.formData.slCode || '—')}</strong></td>
              <td>${escapeHtml(r.accountOf || fallback.formData.accountOf || '—')}</td>
              <td>${escapeHtml(r.glCode || fallback.formData.glCode || '—')}</td>
              <td>${escapeHtml(r.ref)}</td>
              <td style="text-align:right;">${r.debit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.debit) : '—'}</td>
              <td style="text-align:right;">${r.credit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.credit) : '—'}</td>
              <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(r.balance)}</td>
            </tr>
          `).join('') + `
            <tr style="background:#f8fafc; font-weight:700;">
              <td colspan="5" style="text-align:right;">SUBSIDIARY TOTALS:</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.totalDebit)}</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.totalCredit)}</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(calc.finalBalance)}</td>
            </tr>
          `;
          return;
        }

        slBody.innerHTML = sl.rows.map((r) => `
          <tr>
            <td>${escapeHtml(r.entry_date)}</td>
            <td><strong>${escapeHtml(r.sl_code)}</strong></td>
            <td>${escapeHtml(r.account_of)}</td>
            <td>${escapeHtml(r.gl_code)}</td>
            <td>${escapeHtml(r.reference_no)}</td>
            <td style="text-align:right;">${r.debit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.debit) : '—'}</td>
            <td style="text-align:right;">${r.credit > 0 ? '₱ ' + AccountingCalc.formatCurrency(r.credit) : '—'}</td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(r.computed_balance)}</td>
          </tr>
        `).join('');
      } catch (err) {
        slBody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    window._refreshSLView = loadSLView;
    [slFilterCode, slFilterGlCode, slDateFrom, slDateTo].forEach((el) => {
      if (el) el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', loadSLView);
    });
    const btnRefreshSL = document.getElementById('btnRefreshSL');
    if (btnRefreshSL) btnRefreshSL.addEventListener('click', loadSLView);

    const btnGenApp6 = document.getElementById('btnGenerateApp6FromSL');
    if (btnGenApp6) {
      btnGenApp6.addEventListener('click', async () => {
        try {
          const built = await TransactionService.buildSLFormFromDashboard({
            slCode: slFilterCode ? slFilterCode.value : '',
            glCode: slFilterGlCode ? slFilterGlCode.value : ''
          });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app6_sl', built.formData, {
            isGeneratedSummary: true,
            document_no: `SL (${built.count} entries)`,
            status: built.source === 'posted' ? 'Posted' : 'Dashboard'
          });
          showToast(
            built.source === 'posted'
              ? `Generated Appendix 6 (Subsidiary Ledger) from ${built.count} Posted SL entries!`
              : `Generated Appendix 6 (Subsidiary Ledger) from ${built.count} Dashboard entries!`,
            'success'
          );
        } catch (err) {
          showToast('SL Generation Error: ' + err.message, 'warning');
        }
      });
    }

    // Inventory View (Appendices 57 & 58)
    const invBody = document.getElementById('inventoryTableBody');
    async function loadInventoryView() {
      if (!invBody || !AuthService.isAuthenticated()) return;
      invBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:#64748b;">Loading inventory records...</td></tr>';
      try {
        const [slc, sc] = await Promise.all([
          TransactionService.listTransactions({ formId: 'app57_slc', pageSize: 25 }),
          TransactionService.listTransactions({ formId: 'app58_sc', pageSize: 25 })
        ]);
        let rows = [...slc.rows, ...sc.rows];

        // If no dedicated SLC/SC transactions exist yet, show item-bearing transactions (PR, PO, DV)
        if (rows.length === 0) {
          const allRes = await TransactionService.listTransactions({
            formId: 'app60_pr,app61_po,app32_dv',
            pageSize: 50
          });
          rows = (allRes.rows || []).filter((tx) => tx.status !== 'Cancelled');
        }

        if (rows.length === 0) {
          invBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:32px; color:#64748b;">No inventory or item transactions found.</td></tr>';
          return;
        }
        invBody.innerHTML = rows.map((tx) => `
          <tr>
            <td><strong>${escapeHtml(tx.document_no)}</strong></td>
            <td>${escapeHtml(tx.appendix)}</td>
            <td>${escapeHtml(tx.transaction_date)}</td>
            <td>${escapeHtml(tx.description)}</td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</td>
            <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
            <td><button class="btn btn-outline btn-inv-form" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">Open Stock Card</button></td>
          </tr>
        `).join('');

        invBody.querySelectorAll('.btn-inv-form').forEach((b) => {
          b.addEventListener('click', async () => {
            const tx = await TransactionService.getTransactionById(b.getAttribute('data-id'));
            if (tx.form_id === 'app57_slc' || tx.form_id === 'app58_sc') {
              showWorkspaceMode('form');
              DOM.navItems.forEach((n) => n.classList.toggle('active', n.getAttribute('data-form') === tx.form_id));
              loadForm(tx.form_id, TransactionService.toFormData(tx), tx);
            } else {
              // Map PR/PO/DV items into Stock Card (App. 58)
              const scData = {
                entityName: tx.entity_name,
                fundCluster: tx.fund_cluster,
                item: tx.description,
                stockNo: tx.document_no,
                description: tx.description,
                unitOfMeasurement: (tx.items && tx.items[0] && tx.items[0].unit) || 'pc',
                reorderPoint: '',
                rows: (tx.items && tx.items.length ? tx.items : [{ quantity: 1, description: tx.description }]).map((it) => ({
                  date: tx.transaction_date,
                  ref: tx.document_no,
                  receiptQty: it.quantity || 1,
                  issueQty: 0,
                  office: tx.department_office || '',
                  daysToConsume: ''
                }))
              };
              showWorkspaceMode('form');
              DOM.navItems.forEach((n) => n.classList.remove('active'));
              loadForm('app58_sc', scData, {
                isGeneratedSummary: true,
                document_no: `SC (${tx.document_no})`,
                status: tx.status
              });
            }
          });
        });
      } catch (err) {
        invBody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
    window._refreshInventoryView = loadInventoryView;
    const btnRefreshInv = document.getElementById('btnRefreshInventory');
    if (btnRefreshInv) btnRefreshInv.addEventListener('click', loadInventoryView);

    // Liquidation Report Database View (Appendix 44)
    const lrBody = document.getElementById('lrTableBody');
    async function loadLRView() {
      if (!lrBody || !AuthService.isAuthenticated()) return;
      lrBody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;">Loading Liquidation Reports...</td></tr>';
      try {
        const res = await TransactionService.buildLRFormFromDatabase();
        if (!res.records || res.records.length === 0) {
          lrBody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:32px; color:#64748b;">No Liquidation Report (Appendix 44) transactions found in database.</td></tr>';
          return;
        }
        lrBody.innerHTML = res.records.map((tx) => {
          const m = tx.metadata || {};
          const ca = AccountingCalc.parseNum(m.cashAdvanceAmount || 0);
          const spent = AccountingCalc.parseNum(tx.total_amount || 0);
          const diff = spent - ca;
          let reconHtml = '<span style="color:#047857; font-weight:600;">Settled (₱ 0.00)</span>';
          if (diff > 0.005) {
            reconHtml = `<span style="color:#b45309; font-weight:700;">Reimburse: ₱ ${AccountingCalc.formatCurrency(diff)}</span>`;
          } else if (diff < -0.005) {
            reconHtml = `<span style="color:#0369a1; font-weight:700;">Refund: ₱ ${AccountingCalc.formatCurrency(Math.abs(diff))}</span>`;
          }
          return `
            <tr>
              <td><strong>${escapeHtml(tx.document_no)}</strong></td>
              <td>${escapeHtml(tx.transaction_date)}</td>
              <td>${escapeHtml(tx.payee_or_supplier || m.claimantName || '—')}</td>
              <td>${escapeHtml(tx.description)}</td>
              <td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(ca)}</td>
              <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(spent)}</td>
              <td style="text-align:right;">${reconHtml}</td>
              <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
              <td><button class="btn btn-primary btn-lr-open" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">Generate App. 44</button></td>
            </tr>
          `;
        }).join('');

        lrBody.querySelectorAll('.btn-lr-open').forEach((b) => {
          b.addEventListener('click', async () => {
            const tx = await TransactionService.getTransactionById(b.getAttribute('data-id'));
            showWorkspaceMode('form');
            DOM.navItems.forEach((n) => n.classList.toggle('active', n.getAttribute('data-form') === 'app44_lr'));
            loadForm('app44_lr', TransactionService.toFormData(tx), tx);
          });
        });
      } catch (err) {
        lrBody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
    window._refreshLRView = loadLRView;
    const btnRefreshLR = document.getElementById('btnRefreshLR');
    if (btnRefreshLR) btnRefreshLR.addEventListener('click', loadLRView);
    const btnGenApp44 = document.getElementById('btnGenerateApp44FromLR');
    if (btnGenApp44) {
      btnGenApp44.addEventListener('click', async () => {
        const res = await TransactionService.buildLRFormFromDatabase();
        showWorkspaceMode('form');
        DOM.navItems.forEach((n) => n.classList.remove('active'));
        loadForm('app44_lr', res.formData, res.latestTx || {
          isGeneratedSummary: true,
          document_no: `LR (${res.count} records)`,
          status: 'Dashboard'
        });
        showToast(`Generated Appendix 44 (Liquidation Report) from ${res.count} DB record(s)!`, 'success');
      });
    }

    // =========================================================================
    // RECORDS MANAGEMENT CENTER (Phase 8)
    // =========================================================================
    const rcBody = document.getElementById('rcTableBody');
    const rcSearch = document.getElementById('rcSearch');
    const rcDateFrom = document.getElementById('rcDateFrom');
    const rcDateTo = document.getElementById('rcDateTo');
    const rcYear = document.getElementById('rcYear');
    const rcStatus = document.getElementById('rcStatus');
    const rcCreator = document.getElementById('rcCreator');
    const rcSort = document.getElementById('rcSort');
    const rcPageInfo = document.getElementById('rcPageInfo');
    const btnRcPrev = document.getElementById('btnRcPrev');
    const btnRcNext = document.getElementById('btnRcNext');
    const rcTabs = document.querySelectorAll('.rc-tab');
    let rcState = { page: 1, pageSize: 15, totalPages: 1, formIds: '' };

    async function loadRecordsCenter() {
      if (!rcBody || !AuthService.isAuthenticated()) return;
      rcBody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:#64748b;">Querying Supabase records...</td></tr>';

      try {
        if (rcCreator && rcCreator.options.length <= 1) {
          const profiles = await SupabaseService.listProfiles().catch(() => []);
          profiles.forEach((p) => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.full_name;
            rcCreator.appendChild(opt);
          });
        }

        const [sortBy, sortDir] = (rcSort ? rcSort.value : 'transaction_date:desc').split(':');
        const res = await TransactionService.listTransactions({
          formId: rcState.formIds,
          search: rcSearch ? rcSearch.value : '',
          dateFrom: rcDateFrom ? rcDateFrom.value : '',
          dateTo: rcDateTo ? rcDateTo.value : '',
          fiscalYear: rcYear ? rcYear.value : '',
          status: rcStatus ? rcStatus.value : '',
          createdBy: rcCreator ? rcCreator.value : '',
          sortBy,
          sortDir,
          page: rcState.page,
          pageSize: rcState.pageSize
        });

        rcState.totalPages = res.totalPages;
        if (rcPageInfo) rcPageInfo.textContent = `Page ${res.page} of ${res.totalPages} (${res.totalCount} records)`;
        if (btnRcPrev) btnRcPrev.disabled = res.page <= 1;
        if (btnRcNext) btnRcNext.disabled = res.page >= res.totalPages;

        if (!res.rows || res.rows.length === 0) {
          rcBody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:32px; color:#64748b;">No records found for this category or filter criteria.</td></tr>';
          return;
        }

        rcBody.innerHTML = res.rows.map((tx) => `
          <tr>
            <td><strong>${escapeHtml(tx.document_no)}</strong></td>
            <td>${escapeHtml(tx.appendix)}</td>
            <td>${escapeHtml(tx.transaction_date)}</td>
            <td>${escapeHtml(tx.payee_or_supplier || '—')}</td>
            <td style="max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(tx.description)}">${escapeHtml(tx.description)}</td>
            <td style="font-size:8pt;">${escapeHtml((tx.creator && tx.creator.full_name) || '—')}</td>
            <td style="text-align:right; font-weight:700;">₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</td>
            <td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td>
            <td style="white-space:nowrap;">
              <button class="btn btn-outline btn-rc-view" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">History</button>
              <button class="btn btn-primary btn-rc-pdf" data-id="${tx.id}" style="padding:3px 8px; font-size:8pt;">PDF / Form</button>
            </td>
          </tr>
        `).join('');

        rcBody.querySelectorAll('.btn-rc-view').forEach((b) => {
          b.addEventListener('click', () => openTxDetailModal(b.getAttribute('data-id')));
        });
        rcBody.querySelectorAll('.btn-rc-pdf').forEach((b) => {
          b.addEventListener('click', async () => {
            const tx = await TransactionService.getTransactionById(b.getAttribute('data-id'));
            showWorkspaceMode('form');
            DOM.navItems.forEach((n) => n.classList.toggle('active', n.getAttribute('data-form') === tx.form_id));
            loadForm(tx.form_id, TransactionService.toFormData(tx), tx);
          });
        });
      } catch (err) {
        rcBody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }

    window._refreshRecordsCenter = loadRecordsCenter;
    rcTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        rcTabs.forEach((t) => { t.classList.remove('btn-primary', 'active'); t.classList.add('btn-outline'); });
        tab.classList.remove('btn-outline');
        tab.classList.add('btn-primary', 'active');
        rcState.formIds = tab.getAttribute('data-forms') || '';
        rcState.page = 1;
        loadRecordsCenter();
      });
    });
    [rcSearch, rcDateFrom, rcDateTo, rcYear, rcStatus, rcCreator, rcSort].forEach((el) => {
      if (el) el.addEventListener(el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change', () => { rcState.page = 1; loadRecordsCenter(); });
    });
    if (btnRcPrev) btnRcPrev.addEventListener('click', () => { if (rcState.page > 1) { rcState.page--; loadRecordsCenter(); } });
    if (btnRcNext) btnRcNext.addEventListener('click', () => { if (rcState.page < rcState.totalPages) { rcState.page++; loadRecordsCenter(); } });
    const btnRefreshRc = document.getElementById('btnRefreshRecordsCenter');
    if (btnRefreshRc) btnRefreshRc.addEventListener('click', loadRecordsCenter);

    // =========================================================================
    // LIVE DASHBOARD & REPORTS CENTER (Phase 9)
    // =========================================================================
    const dashKpiGrid = document.getElementById('dashKpiGrid');
    const dashYear = document.getElementById('dashFiscalYear');
    const dashByTypeBody = document.getElementById('dashByTypeBody');
    const dashByMonthBody = document.getElementById('dashByMonthBody');
    const dashRecentTxBody = document.getElementById('dashRecentTxBody');
    const dashRecentActBody = document.getElementById('dashRecentActBody');

    async function loadDashboard() {
      if (!dashKpiGrid || !AuthService.isAuthenticated()) return;
      dashKpiGrid.innerHTML = '<div class="kpi-card"><div class="kpi-label">Loading...</div></div>';
      try {
        const m = await TransactionService.getDashboardMetrics(dashYear ? dashYear.value : '');
        const c = m.counts;
        const user = AuthService.getCurrentUser() || {};
        const attSection = document.getElementById('dashAttentionSection');
        if (attSection) {
          const isAdmin = AuthService.isAdmin();
          let attTitle = '';
          let attDesc = '';
          let attActionLabel = '';
          let attTarget = 'transactions';

          if (isAdmin) {
            let pendingUsers = 0;
            try {
              const allProfiles = await SupabaseService.listProfiles();
              pendingUsers = (allProfiles || []).filter((p) => p.is_active === false).length;
            } catch (e) { /* ignore */ }
            attTitle = `Admin Oversight: ${pendingUsers} User(s) Pending Approval · ${c.pending} Transaction(s) Pending`;
            attDesc = `${c.approved} approved transaction(s) ready to post. Approve new users in User Management or process workflows in Approval Center.`;
            attActionLabel = pendingUsers > 0 ? 'Approve Users' : 'Open Approval Center';
            attTarget = pendingUsers > 0 ? 'users' : 'approvals';
          } else {
            attTitle = `My Workspace: ${c.draft + c.rejected} Transaction(s) Need Attention`;
            attDesc = `You have ${c.draft} Draft(s), ${c.pending} Submitted, ${c.posted} Posted, and ${c.rejected} Rejected record(s). Only your own records are shown.`;
            attActionLabel = 'Manage My Transactions';
            attTarget = 'transactions';
          }

          attSection.innerHTML = `
            <div class="attention-banner">
              <div>
                <h3>${escapeHtml(attTitle)}</h3>
                <p>${escapeHtml(attDesc)}</p>
              </div>
              <button type="button" class="btn btn-success" id="btnDashAttentionGo">${escapeHtml(attActionLabel)}</button>
            </div>
          `;
          const btnAttGo = document.getElementById('btnDashAttentionGo');
          if (btnAttGo) {
            btnAttGo.addEventListener('click', () => {
              showWorkspaceMode(attTarget);
              if (attTarget === 'approvals' && window._refreshApprovalsQueue) window._refreshApprovalsQueue();
              else if (attTarget === 'users' && window._refreshUsersView) window._refreshUsersView();
              else if (window._refreshTransactionsTable) window._refreshTransactionsTable();
            });
          }
        }

        dashKpiGrid.innerHTML = `
          <div class="kpi-card kpi-accent-emerald kpi-clickable" data-kpi-status=""><div class="kpi-label">Total Active Amount</div><div class="kpi-value" style="color:#065f46;">₱ ${AccountingCalc.formatCurrency(m.totalAmount)}</div><div class="kpi-sub">Excluding cancelled</div></div>
          <div class="kpi-card kpi-accent-primary kpi-clickable" data-kpi-status=""><div class="kpi-label">Total Transactions</div><div class="kpi-value">${c.total}</div><div class="kpi-sub">Click to view all</div></div>
          <div class="kpi-card kpi-clickable" data-kpi-status="Draft"><div class="kpi-label">Draft</div><div class="kpi-value">${c.draft}</div><div class="kpi-sub">Filter Drafts &rarr;</div></div>
          <div class="kpi-card kpi-accent-amber kpi-clickable" data-kpi-status="Submitted"><div class="kpi-label">Pending Approval</div><div class="kpi-value" style="color:#b45309;">${c.pending}</div><div class="kpi-sub">Submitted / Under Review</div></div>
          <div class="kpi-card kpi-accent-green kpi-clickable" data-kpi-status="Approved"><div class="kpi-label">Approved</div><div class="kpi-value" style="color:#047857;">${c.approved}</div><div class="kpi-sub">Ready for posting</div></div>
          <div class="kpi-card kpi-accent-green kpi-clickable" data-kpi-status="Posted"><div class="kpi-label">Posted to Ledgers</div><div class="kpi-value" style="color:#14532d;">${c.posted}</div><div class="kpi-sub">Finalized in GL/SL</div></div>
          <div class="kpi-card kpi-accent-red kpi-clickable" data-kpi-status="Rejected"><div class="kpi-label">Rejected</div><div class="kpi-value" style="color:#b91c1c;">${c.rejected}</div><div class="kpi-sub">Needs correction</div></div>
          <div class="kpi-card kpi-clickable" data-kpi-status="Cancelled"><div class="kpi-label">Cancelled</div><div class="kpi-value" style="color:#64748b;">${c.cancelled}</div><div class="kpi-sub">Voided / Reversed</div></div>
        `;

        dashKpiGrid.querySelectorAll('[data-kpi-status]').forEach((card) => {
          card.addEventListener('click', () => {
            const st = card.getAttribute('data-kpi-status');
            if (filterStatus) filterStatus.value = st;
            showWorkspaceMode('transactions');
            renderTxActiveFilters();
            loadTransactionsTable();
          });
        });

        const typeEntries = Object.entries(m.byType);
        dashByTypeBody.innerHTML = typeEntries.length
          ? typeEntries.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td style="text-align:right;">${v.count}</td><td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(v.amount)}</td></tr>`).join('')
          : '<tr><td colspan="3" style="color:#64748b; text-align:center;">No transactions yet</td></tr>';

        const monthEntries = Object.entries(m.byMonth).sort((a, b) => b[0].localeCompare(a[0]));
        dashByMonthBody.innerHTML = monthEntries.length
          ? monthEntries.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td style="text-align:right;">${v.count}</td><td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(v.amount)}</td></tr>`).join('')
          : '<tr><td colspan="3" style="color:#64748b; text-align:center;">No monthly data yet</td></tr>';

        dashRecentTxBody.innerHTML = m.recentTransactions.length
          ? m.recentTransactions.map((tx) => `<tr><td><strong>${escapeHtml(tx.document_no)}</strong></td><td>${escapeHtml(tx.transaction_date)}</td><td><span class="${statusBadgeClass(tx.status)}">${escapeHtml(tx.status)}</span></td><td style="text-align:right;">₱ ${AccountingCalc.formatCurrency(tx.total_amount)}</td></tr>`).join('')
          : '<tr><td colspan="4" style="color:#64748b; text-align:center;">No recent transactions</td></tr>';

        dashRecentActBody.innerHTML = m.recentActivities.length
          ? m.recentActivities.map((a) => `<tr><td>${new Date(a.performed_at).toLocaleString()}</td><td>${escapeHtml(a.table_name)}</td><td><strong>${escapeHtml(a.action)}</strong></td></tr>`).join('')
          : '<tr><td colspan="3" style="color:#64748b; text-align:center;">No recent activities</td></tr>';
      } catch (err) {
        dashKpiGrid.innerHTML = `<div class="kpi-card" style="color:#dc2626;">Error: ${escapeHtml(err.message)}</div>`;
      }
    }

    window._refreshDashboard = loadDashboard;
    if (dashYear) dashYear.addEventListener('change', loadDashboard);
    const btnRefreshDash = document.getElementById('btnRefreshDashboard');
    if (btnRefreshDash) btnRefreshDash.addEventListener('click', loadDashboard);

    const btnDashNewTx = document.getElementById('btnDashNewTx');
    if (btnDashNewTx) {
      btnDashNewTx.addEventListener('click', () => {
        showWorkspaceMode('transactions');
        if (window._refreshTransactionsTable) window._refreshTransactionsTable();
        const btnNewTxEl = document.getElementById('btnNewTransaction');
        if (btnNewTxEl) btnNewTxEl.click();
      });
    }
    const btnDashApprovals = document.getElementById('btnDashApprovals');
    if (btnDashApprovals) {
      btnDashApprovals.addEventListener('click', () => {
        showWorkspaceMode('approvals');
        if (window._refreshApprovalsQueue) window._refreshApprovalsQueue();
      });
    }
    const btnDashGL = document.getElementById('btnDashGL');
    if (btnDashGL) {
      btnDashGL.addEventListener('click', () => {
        showWorkspaceMode('gl');
        if (window._refreshGLView) window._refreshGLView();
      });
    }

    const btnDashGenerateRCI = document.getElementById('btnDashGenerateRCI');
    if (btnDashGenerateRCI) {
      btnDashGenerateRCI.addEventListener('click', async () => {
        try {
          btnDashGenerateRCI.disabled = true;
          btnDashGenerateRCI.textContent = 'Generating RCI...';
          const fy = dashYear ? dashYear.value : '';
          const rci = await TransactionService.buildRCIFormFromDatabase({ fiscalYear: fy });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app35_rci', rci.formData, {
            isGeneratedSummary: true,
            document_no: `RCI (${rci.count} transactions)`,
            status: 'Dashboard'
          });
          showToast(`Generated Report of Checks Issued (Appendix 35) from ${rci.count} transaction(s) in Supabase!`, 'success');
        } catch (err) {
          showToast('RCI Generation Error: ' + err.message, 'warning');
        } finally {
          btnDashGenerateRCI.disabled = false;
          btnDashGenerateRCI.textContent = 'Generate RCI (App. 35)';
        }
      });
    }

    const btnDashGenerateLR = document.getElementById('btnDashGenerateLR');
    if (btnDashGenerateLR) {
      btnDashGenerateLR.addEventListener('click', async () => {
        try {
          btnDashGenerateLR.disabled = true;
          const fy = dashYear ? dashYear.value : '';
          const lr = await TransactionService.buildLRFormFromDatabase({ fiscalYear: fy });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app44_lr', lr.formData, lr.latestTx || {
            isGeneratedSummary: true,
            document_no: `LR (${lr.count} records)`,
            status: 'Dashboard'
          });
          showToast(`Generated Liquidation Report (Appendix 44) from ${lr.count} DB record(s)!`, 'success');
        } catch (err) {
          showToast('LR Generation Error: ' + err.message, 'warning');
        } finally {
          btnDashGenerateLR.disabled = false;
        }
      });
    }

    const btnDashGenerateGL = document.getElementById('btnDashGenerateGL');
    if (btnDashGenerateGL) {
      btnDashGenerateGL.addEventListener('click', async () => {
        try {
          btnDashGenerateGL.disabled = true;
          const fy = dashYear ? dashYear.value : '';
          const built = await TransactionService.buildGLFormFromDashboard({ fiscalYear: fy });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app5_gl', built.formData, {
            isGeneratedSummary: true,
            document_no: `GL (${built.count} entries)`,
            status: built.source === 'posted' ? 'Posted' : 'Dashboard'
          });
          showToast(
            built.source === 'posted'
              ? `Generated General Ledger (Appendix 5) from ${built.count} Posted GL entries!`
              : `Generated General Ledger (Appendix 5) from ${built.count} Dashboard entries!`,
            'success'
          );
        } catch (err) {
          showToast('GL Generation Error: ' + err.message, 'warning');
        } finally {
          btnDashGenerateGL.disabled = false;
        }
      });
    }

    const btnDashGenerateSL = document.getElementById('btnDashGenerateSL');
    if (btnDashGenerateSL) {
      btnDashGenerateSL.addEventListener('click', async () => {
        try {
          btnDashGenerateSL.disabled = true;
          const fy = dashYear ? dashYear.value : '';
          const built = await TransactionService.buildSLFormFromDashboard({ fiscalYear: fy });
          showWorkspaceMode('form');
          DOM.navItems.forEach((n) => n.classList.remove('active'));
          loadForm('app6_sl', built.formData, {
            isGeneratedSummary: true,
            document_no: `SL (${built.count} entries)`,
            status: built.source === 'posted' ? 'Posted' : 'Dashboard'
          });
          showToast(
            built.source === 'posted'
              ? `Generated Subsidiary Ledger (Appendix 6) from ${built.count} Posted SL entries!`
              : `Generated Subsidiary Ledger (Appendix 6) from ${built.count} Dashboard entries!`,
            'success'
          );
        } catch (err) {
          showToast('SL Generation Error: ' + err.message, 'warning');
        } finally {
          btnDashGenerateSL.disabled = false;
        }
      });
    }

    // Reports Center
    let lastReport = null;
    const rptPreview = document.getElementById('reportPreviewCard');
    const btnGenRpt = document.getElementById('btnGenerateReport');
    const btnExpCsv = document.getElementById('btnExportReportCsv');
    const btnPrintRpt = document.getElementById('btnPrintReport');
    const btnSheetRpt = document.getElementById('btnExportReportSheet');
    if (btnSheetRpt && typeof google !== 'undefined' && google.script && google.script.run) {
      btnSheetRpt.style.display = 'inline-flex';
      btnSheetRpt.addEventListener('click', () => {
        if (!lastReport || !lastReport.rows.length) {
          showToast('Generate a report with rows before sending to Google Sheets.', 'warning');
          return;
        }
        google.script.run
          .withSuccessHandler((msg) => showToast(msg, 'success'))
          .withFailureHandler((err) => alert('Google Sheets Export Error: ' + err.message))
          .exportReportToSheet(lastReport.title, lastReport.columns, lastReport.rows);
      });
    }

    async function runReport() {
      if (!rptPreview) return;
      rptPreview.innerHTML = '<p style="text-align:center; padding:24px; color:#64748b;">Generating report from Supabase...</p>';
      try {
        const type = document.getElementById('rptTypeSelect').value;
        const dateFrom = document.getElementById('rptDateFrom').value;
        const dateTo = document.getElementById('rptDateTo').value;
        const fiscalYear = document.getElementById('rptFiscalYear').value;

        lastReport = await TransactionService.generateReportData(type, { dateFrom, dateTo, fiscalYear });
        if (lastReport.rows.length === 0) {
          rptPreview.innerHTML = `<h3 style="margin-top:0;">${escapeHtml(lastReport.title)}</h3><p style="color:#64748b;">No matching records found for the selected period.</p>`;
          return;
        }
        rptPreview.innerHTML = `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <h3 style="margin:0; font-size:11pt;">${escapeHtml(lastReport.title)}</h3>
            <span style="font-size:8.5pt; font-weight:700; color:#047857;">${escapeHtml(lastReport.summary)}</span>
          </div>
          <table class="tx-table">
            <thead><tr>${lastReport.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
            <tbody>${lastReport.rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        `;
      } catch (err) {
        rptPreview.innerHTML = `<p style="color:#dc2626;">Report Error: ${escapeHtml(err.message)}</p>`;
      }
    }

    if (btnGenRpt) btnGenRpt.addEventListener('click', runReport);
    if (btnExpCsv) {
      btnExpCsv.addEventListener('click', () => {
        if (!lastReport || !lastReport.rows.length) {
          showToast('Generate a report with rows before exporting CSV.', 'warning');
          return;
        }
        const fname = `${lastReport.title.replace(/[^a-z0-9]+/gi, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
        TransactionService.exportToCsv(fname, lastReport.columns, lastReport.rows);
        showToast('CSV exported!', 'success');
      });
    }
    if (btnPrintRpt) btnPrintRpt.addEventListener('click', () => window.print());

    // =========================================================================
    // AUDIT TRAIL, USER MANAGEMENT & SYSTEM SETTINGS (Phase 10)
    // =========================================================================
    const auditBody = document.getElementById('auditTableBody');
    const auditActionFilter = document.getElementById('auditActionFilter');
    const btnRefreshAudit = document.getElementById('btnRefreshAudit');

    async function loadAuditTrail() {
      if (!auditBody || !AuthService.isAuthenticated()) return;
      auditBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">Loading append-only audit logs...</td></tr>';
      try {
        const logs = await TransactionService.getAuditLogs({
          action: auditActionFilter ? auditActionFilter.value : ''
        });
        if (!logs || logs.length === 0) {
          auditBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748b;">No audit log entries recorded yet.</td></tr>';
          return;
        }
        auditBody.innerHTML = logs.map((l) => {
          const performer = l.performer ? `${l.performer.full_name} (${l.performer.role})` : 'System / Trigger';
          const statusInfo = l.new_values && l.new_values.status
            ? `Status: ${l.old_values && l.old_values.status ? l.old_values.status + ' → ' : ''}${l.new_values.status} (${l.new_values.document_no || ''})`
            : (l.new_values && l.new_values.document_no) || '';
          return `
            <tr>
              <td>${new Date(l.performed_at).toLocaleString()}</td>
              <td>${escapeHtml(l.table_name)}</td>
              <td><strong>${escapeHtml(l.action)}</strong></td>
              <td>${escapeHtml(performer)}</td>
              <td style="font-family:monospace; font-size:7.5pt;">${escapeHtml(l.record_id || '—')}</td>
              <td style="font-size:8pt;">${escapeHtml(statusInfo || '—')}</td>
            </tr>
          `;
        }).join('');
      } catch (err) {
        auditBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
    window._refreshAuditTrail = loadAuditTrail;
    if (auditActionFilter) auditActionFilter.addEventListener('change', loadAuditTrail);
    if (btnRefreshAudit) btnRefreshAudit.addEventListener('click', loadAuditTrail);

    // User Management (Admin)
    const usersBody = document.getElementById('usersTableBody');
    const btnRefreshUsers = document.getElementById('btnRefreshUsers');

    async function loadUsersView() {
      if (!usersBody || !AuthService.isAuthenticated()) return;
      usersBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">Loading user profiles...</td></tr>';
      try {
        const profiles = await SupabaseService.listProfiles();
        const isAdmin = AuthService.hasRole('admin');
        if (!profiles || profiles.length === 0) {
          usersBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:32px; color:#64748b;">No user profiles found.</td></tr>';
          return;
        }
        usersBody.innerHTML = profiles.map((p) => `
          <tr>
            <td><strong>${escapeHtml(p.full_name)}</strong></td>
            <td>${escapeHtml(p.email)}</td>
            <td>${escapeHtml(p.agency || '')} / ${escapeHtml(p.department || '')}</td>
            <td>${escapeHtml(AuthService.getRoleLabel(p.role))}</td>
            <td><span class="status-badge ${p.is_active ? 'status-approved' : 'status-under-review'}">${p.is_active ? 'Approved / Active' : 'Pending Approval'}</span></td>
            <td>
              ${isAdmin && p.role !== 'admin' ? `<button class="btn ${p.is_active ? 'btn-outline' : 'btn-success'} btn-usr-toggle" data-uid="${p.id}" data-active="${p.is_active}" style="padding:3px 10px; font-size:8pt;">${p.is_active ? 'Suspend' : 'Approve User'}</button>` : (p.role === 'admin' ? '<span style="font-size:8pt; color:#047857; font-weight:700;">Single Admin</span>' : 'Read-Only')}
            </td>
          </tr>
        `).join('');

        if (isAdmin) {
          usersBody.querySelectorAll('.btn-usr-toggle').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const current = btn.getAttribute('data-active') === 'true';
              try {
                await SupabaseService.updateProfile(btn.getAttribute('data-uid'), { is_active: !current });
                showToast(!current ? 'User approved and activated!' : 'User suspended.', 'info');
                loadUsersView();
                if (window._refreshDashboard) window._refreshDashboard();
              } catch (err) {
                alert('Update Error: ' + err.message);
              }
            });
          });
        }
      } catch (err) {
        usersBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
    window._refreshUsersView = loadUsersView;
    if (btnRefreshUsers) btnRefreshUsers.addEventListener('click', loadUsersView);

    // System Settings (Accounting Periods)
    const periodsBody = document.getElementById('periodsTableBody');
    const btnRefreshSettings = document.getElementById('btnRefreshSettings');

    async function loadSettingsView() {
      if (!periodsBody || !AuthService.isAuthenticated()) return;
      periodsBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:24px; color:#64748b;">Loading accounting periods...</td></tr>';
      try {
        const periods = await TransactionService.listAccountingPeriods();
        const canManage = AuthService.hasRole('admin', 'accountant');
        periodsBody.innerHTML = periods.map((p) => `
          <tr>
            <td><strong>${p.fiscal_year}</strong></td>
            <td>${escapeHtml(p.period_name)}</td>
            <td>${escapeHtml(p.start_date)}</td>
            <td>${escapeHtml(p.end_date)}</td>
            <td><span class="status-badge ${p.is_closed ? 'status-rejected' : 'status-approved'}">${p.is_closed ? 'Closed' : 'Open'}</span></td>
            <td>
              ${canManage ? `<button class="btn btn-outline btn-period-toggle" data-pid="${p.id}" data-closed="${p.is_closed}" style="padding:3px 8px; font-size:8pt;">${p.is_closed ? 'Reopen Period' : 'Close Period'}</button>` : 'Read-Only'}
            </td>
          </tr>
        `).join('');

        if (canManage) {
          periodsBody.querySelectorAll('.btn-period-toggle').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const isClosed = btn.getAttribute('data-closed') === 'true';
              try {
                await TransactionService.toggleAccountingPeriod(btn.getAttribute('data-pid'), !isClosed);
                showToast(`Period ${!isClosed ? 'closed' : 'reopened'}.`, 'info');
                loadSettingsView();
              } catch (err) {
                alert('Period Update Error: ' + err.message);
              }
            });
          });
        }
      } catch (err) {
        periodsBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:#dc2626;">Error: ${escapeHtml(err.message)}</td></tr>`;
      }
    }
    window._refreshSettingsView = loadSettingsView;
    if (btnRefreshSettings) btnRefreshSettings.addEventListener('click', loadSettingsView);
  }

  // Run on DOM ready
  document.addEventListener('DOMContentLoaded', init);
})();
