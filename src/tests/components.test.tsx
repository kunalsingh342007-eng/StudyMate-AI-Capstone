import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { PriorityCard } from '../components/dashboard/PriorityCard';
import { StatsGrid } from '../components/dashboard/StatsGrid';
import { Sidebar } from '../components/layout/Sidebar';
import { AppHeader } from '../components/layout/AppHeader';
import { StorageService } from '../services/storage/storageService';
import { StudyTask, StudyProgress } from '../types';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    currentUser: null,
    userProfile: StorageService.getUserProfile(),
    preferences: StorageService.getPreferences(),
    theme: 'light',
    setTheme: vi.fn(),
    loading: false,
    updateProfile: vi.fn().mockResolvedValue(undefined),
    updatePreferences: vi.fn().mockResolvedValue(undefined),
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    logout: vi.fn(),
    sendVerificationEmail: vi.fn(),
    reloadUser: vi.fn(),
  }),
}));

describe('Dashboard Component Testing', () => {
  beforeEach(() => {
    localStorage.clear();
    StorageService.setActiveUser(null);
  });

  it('renders PriorityCard with top high-priority task details', () => {
    const mockTask: StudyTask = {
      id: 'task-1',
      day: 'Day 1',
      date: '2026-05-01',
      topic: 'Calculus',
      subtopic: 'Integration by Parts',
      durationMinutes: 45,
      priority: 'High',
      difficulty: 'Intermediate',
      learningObjective: 'Master integration techniques',
      revisionTask: 'Recite formula',
      practiceRecommendation: 'Solve 5 problems',
      status: 'pending',
    };

    render(
      <BrowserRouter>
        <PriorityCard task={mockTask} totalPendingToday={2} />
      </BrowserRouter>
    );

    expect(screen.getByText('Calculus')).toBeDefined();
    expect(screen.getByText('Integration by Parts')).toBeDefined();
    expect(screen.getByText(/45 min/i)).toBeDefined();
  });

  it('renders honest empty state when no tasks exist vs completed state when tasks are finished', () => {
    const { rerender } = render(
      <BrowserRouter>
        <PriorityCard task={null} totalPendingToday={0} hasAnyTasks={false} />
      </BrowserRouter>
    );

    expect(screen.getByText(/No tasks yet/i)).toBeDefined();
    expect(screen.getByText(/Create Task/i)).toBeDefined();

    rerender(
      <BrowserRouter>
        <PriorityCard task={null} totalPendingToday={0} hasAnyTasks={true} />
      </BrowserRouter>
    );

    expect(screen.getByText(/All Scheduled Tasks Completed/i)).toBeDefined();
  });

  it('renders StatsGrid progress metrics without duplicate Active Streak card', () => {
    const mockProgress: StudyProgress = {
      streakDays: 12,
      totalHoursStudied: 42.5,
      completedTasksCount: 87,
      totalTasksCount: 100,
      quizzesTaken: 14,
      averageQuizScore: 78,
      weakTopicsIdentified: ['Trees'],
      masteredTopics: ['Arrays', 'Recursion'],
      lastStudyDate: '2026-05-01',
    };

    render(<StatsGrid progress={mockProgress} activePlan={null} />);

    expect(screen.queryByText('Active Streak')).toBeNull();
    expect(screen.queryByText('12 Days')).toBeNull();
    expect(screen.getByText('42.5h')).toBeDefined();
    expect(screen.getByText(/87 \/ 100/i)).toBeDefined();
    expect(screen.getByText('14')).toBeDefined();
    expect(screen.getByText('3')).toBeDefined();
    expect(screen.getByText('Not set')).toBeDefined();
  });

  it('omits Profile, Settings, Daily Study Goal, and duplicate Streak from Sidebar while AppHeader preserves them in top-right controls', () => {
    render(
      <BrowserRouter>
        <Sidebar />
        <AppHeader
          onOpenMobileMenu={vi.fn()}
          onOpenSearch={vi.fn()}
          onOpenAuthModal={vi.fn()}
        />
      </BrowserRouter>
    );

    // Sidebar keeps primary study workspace nav without Profile, Settings, Daily Study Goal, or Streak
    expect(screen.getByRole('link', { name: /Studio Home/i })).toBeDefined();
    expect(screen.getByRole('link', { name: /Study Notes/i })).toBeDefined();
    expect(screen.queryByRole('link', { name: /^Profile$/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Settings$/i })).toBeNull();
    expect(screen.queryByText(/Daily Study Goal/i)).toBeNull();
    expect(screen.queryByText(/Plan Tasks/i)).toBeNull();
    expect(screen.queryByText(/No streak yet/i)).toBeNull();
    expect(screen.queryByText(/Day Streak/i)).toBeNull();

    // Top-right header retains Streak link and Profile/Settings menu items
    expect(screen.getByTitle(/Current active streak/i)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /User profile menu/i }));
    expect(screen.getByRole('link', { name: /Student Profile/i }).getAttribute('href')).toBe('/profile');
    expect(screen.getByRole('link', { name: /Settings & Preferences/i }).getAttribute('href')).toBe('/settings');
  });
});

