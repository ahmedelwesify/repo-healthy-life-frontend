import { Routes } from '@angular/router';

import { authGuard } from './services/auth.guard';

export const routes: Routes = [

// Default Route
{
path: '',
redirectTo: 'login',
pathMatch: 'full',
},

// Authentication Pages (Without Sidebar)
{
path: 'login',
loadComponent: () =>
import('./pages/login/login').then((m) => m.Login),
},

{
path: 'register',
loadComponent: () =>
import('./pages/register/register').then((m) => m.Register),
},

{
path: 'verify-email',
loadComponent: () =>
import('./pages/verify-email/verify-email').then((m) => m.VerifyEmail),
},

{
path: 'forgot-password',
loadComponent: () =>
import('./pages/forgot-password/forgot-password').then(
(m) => m.ForgotPassword
),
},

{
path: 'complete-profile',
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
    loadComponent: () =>
      import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
  },

  {
    path: 'analytics',
    loadComponent: () =>
      import('./pages/analytics/analytics').then((m) => m.Analytics),
  },

  {
    path: 'profile',
    loadComponent: () =>
      import('./pages/profile/profile').then((m) => m.Profile),
  },

  {
    path: 'nutrition',
    loadComponent: () =>
      import('./pages/nutrition/nutrition').then((m) => m.Nutrition),
  },

  {
    path: 'workouts',
    loadComponent: () =>
      import('./pages/workouts/workouts').then((m) => m.Workouts),
  },

  {
    path: 'bro-split',
    loadComponent: () =>
      import('./pages/bro-split/bro-split').then((m) => m.BroSplit),
  },

  {
    path: 'arnold-split',
    loadComponent: () =>
      import('./pages/arnold-split/arnold-split').then(
        (m) => m.ArnoldSplit
      ),
  },

  {
    path: 'anterior-posterior',
    loadComponent: () =>
      import('./pages/anterior-posterior/anterior-posterior').then(
        (m) => m.AnteriorPosterior
      ),
  },

  {
    path: 'push-pull-legs',
    loadComponent: () =>
      import('./pages/push-pull-legs/push-pull-legs').then(
        (m) => m.PushPullLegs
      ),
  },

  {
    path: 'upper-lower',
    loadComponent: () =>
      import('./pages/upper-lower/upper-lower').then(
        (m) => m.UpperLower
      ),
  },

  {
    path: 'cardio',
    loadComponent: () =>
      import('./pages/cardio/cardio').then(
        (m) => m.Cardio
      ),
  },

  {
    path: 'water-tracker',
    loadComponent: () =>
      import('./pages/water-tracker/water-tracker').then(
        (m) => m.WaterTracker
      ),
  },

  {
    path: 'sleep',
    loadComponent: () =>
      import('./pages/sleep/sleep').then((m) => m.Sleep),
  },

  {
    path: 'settings',
    loadComponent: () =>
      import('./pages/settings/settings').then((m) => m.Settings),
  },

],


},

// Unknown Routes
{
path: '**',
redirectTo: 'dashboard',
},

];
