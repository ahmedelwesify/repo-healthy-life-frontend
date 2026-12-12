import { Routes } from '@angular/router';

import { authGuard } from './services/auth.guard';

export const routes: Routes = [

// Default Route
// A session that is already stored goes straight to the dashboard. Visitors
// with no session are caught by the layout's authGuard, which sends them to
// /login, so this no longer drops a signed-in user on the sign-in page every
// time the site is opened from its root.
{
path: '',
redirectTo: 'dashboard',
pathMatch: 'full',
},

// Authentication Pages (Without Sidebar)
{
path: 'login',
title: 'Sign In · Healthy Life',
loadComponent: () =>
import('./pages/login/login').then((m) => m.Login),
},

{
path: 'register',
title: 'Create Account · Healthy Life',
loadComponent: () =>
import('./pages/register/register').then((m) => m.Register),
},

{
path: 'verify-email',
title: 'Verify Email · Healthy Life',
loadComponent: () =>
import('./pages/verify-email/verify-email').then((m) => m.VerifyEmail),
},

{
path: 'forgot-password',
title: 'Reset Password · Healthy Life',
loadComponent: () =>
import('./pages/forgot-password/forgot-password').then(
(m) => m.ForgotPassword
),
},

// Completing the profile writes to the signed-in user's record, so it needs a
// session like every page inside the layout.
{
path: 'complete-profile',
title: 'Complete Profile · Healthy Life',
canActivate: [authGuard],
loadComponent: () =>
import('./pages/complete-profile/complete-profile').then(
(m) => m.CompleteProfile
),
},

// Main Layout (With Shared Sidebar)
{
path: '',
loadComponent: () =>
import('./layout/main-layout').then((m) => m.MainLayout),

// Every page inside the layout needs a signed-in user with a live token.
canActivate: [authGuard],

children: [

  {
    path: 'dashboard',
    title: 'Dashboard · Healthy Life',
    loadComponent: () =>
      import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
  },

  {
    path: 'analytics',
    title: 'Analytics · Healthy Life',
    loadComponent: () =>
      import('./pages/analytics/analytics').then((m) => m.Analytics),
  },

  {
    path: 'medical',
    title: 'Medical · Healthy Life',
    loadComponent: () =>
      import('./pages/medical/medical').then((m) => m.Medical),
  },

  {
    path: 'profile',
    title: 'Profile · Healthy Life',
    loadComponent: () =>
      import('./pages/profile/profile').then((m) => m.Profile),
  },

  {
    path: 'nutrition',
    title: 'Nutrition · Healthy Life',
    loadComponent: () =>
      import('./pages/nutrition/nutrition').then((m) => m.Nutrition),
  },

  {
    path: 'workouts',
    title: 'Workouts · Healthy Life',
    loadComponent: () =>
      import('./pages/workouts/workouts').then((m) => m.Workouts),
  },

  {
    path: 'bro-split',
    title: 'Bro Split · Healthy Life',
    loadComponent: () =>
      import('./pages/bro-split/bro-split').then((m) => m.BroSplit),
  },

  {
    path: 'arnold-split',
    title: 'Arnold Split · Healthy Life',
    loadComponent: () =>
      import('./pages/arnold-split/arnold-split').then(
        (m) => m.ArnoldSplit
      ),
  },

  {
    path: 'anterior-posterior',
    title: 'Anterior / Posterior · Healthy Life',
    loadComponent: () =>
      import('./pages/anterior-posterior/anterior-posterior').then(
        (m) => m.AnteriorPosterior
      ),
  },

  {
    path: 'push-pull-legs',
    title: 'Push Pull Legs · Healthy Life',
    loadComponent: () =>
      import('./pages/push-pull-legs/push-pull-legs').then(
        (m) => m.PushPullLegs
      ),
  },

  {
    path: 'upper-lower',
    title: 'Upper / Lower · Healthy Life',
    loadComponent: () =>
      import('./pages/upper-lower/upper-lower').then(
        (m) => m.UpperLower
      ),
  },

  {
    path: 'cardio',
    title: 'Cardio · Healthy Life',
    loadComponent: () =>
      import('./pages/cardio/cardio').then(
        (m) => m.Cardio
      ),
  },

  {
    path: 'water-tracker',
    title: 'Water · Healthy Life',
    loadComponent: () =>
      import('./pages/water-tracker/water-tracker').then(
        (m) => m.WaterTracker
      ),
  },

  {
    path: 'sleep',
    title: 'Sleep · Healthy Life',
    loadComponent: () =>
      import('./pages/sleep/sleep').then((m) => m.Sleep),
  },

  {
    path: 'settings',
    title: 'Settings · Healthy Life',
    loadComponent: () =>
      import('./pages/settings/settings').then((m) => m.Settings),
  },

  // The password form lives behind its own route so it is not open on the
  // Settings page for anyone who walks past it.
  {
    path: 'settings/change-password',
    title: 'Change Password · Healthy Life',
    loadComponent: () =>
      import('./pages/change-password/change-password').then(
        (m) => m.ChangePassword
      ),
  },

],


},

// Unknown Routes
{
path: '**',
title: 'Page not found · Healthy Life',
loadComponent: () =>
import('./pages/not-found/not-found').then((m) => m.NotFound),
},

];
