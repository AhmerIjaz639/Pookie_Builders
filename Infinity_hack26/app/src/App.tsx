import { useEffect, useState } from 'react';
import { apiClient } from './services/apiClient';
import type { ClinicInfo, UserProfile } from './types/shifacare';
import { LoginView } from './components/LoginView';
import { PatientDashboard } from './components/PatientDashboard';
import { ReceptionDashboard } from './components/ReceptionDashboard';
import { DoctorDashboard } from './components/DoctorDashboard';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [clinic, setClinic] = useState<ClinicInfo | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    let active = true;
    apiClient
      .me()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        setClinic(res.clinic);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (active) setBootstrapping(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    await apiClient.logout();
    setUser(null);
    setClinic(null);
  }

  if (bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC]">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-bold text-[#0F2942]">ShifaCare</p>
          <p className="text-xs text-slate-500">Loading clinic session...</p>
        </div>
      </div>
    );
  }

  if (!user || !clinic) {
    return (
      <LoginView
        onLoginSuccess={(loggedInUser, clinicInfo) => {
          setUser(loggedInUser);
          setClinic(clinicInfo);
        }}
      />
    );
  }

  if (user.role === 'reception') {
    return <ReceptionDashboard user={user} clinic={clinic} onLogout={handleLogout} />;
  }
  if (user.role === 'doctor') {
    return <DoctorDashboard user={user} clinic={clinic} onLogout={handleLogout} />;
  }

  return <PatientDashboard user={user} clinic={clinic} onLogout={handleLogout} />;
}
