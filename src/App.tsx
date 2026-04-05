/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  User, 
  Bell, 
  LogOut, 
  Search, 
  ChevronLeft, 
  Phone, 
  MapPin, 
  Droplets, 
  Scan, 
  Camera, 
  Plus, 
  X, 
  CheckCircle2, 
  Receipt, 
  QrCode, 
  Banknote,
  ShieldCheck,
  History as HistoryIcon,
  Briefcase,
  ChevronRight,
  Edit3,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  ChevronUp,
  ChevronDown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db } from './firebase';
import { 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  doc, 
  updateDoc, 
  addDoc, 
  serverTimestamp,
  getDoc,
  setDoc,
  deleteField,
  getDocs,
  Timestamp
} from 'firebase/firestore';

// --- Types ---

type JobStatus = 'Open' | 'In Process' | 'Closed' | 'InProcess';
type ServiceType = 'Installation' | 'Service' | 'Repair' | 'Re-installation';

interface SparePart {
  id: string;
  name: string;
  price: number;
}

interface Job {
  id: string;
  customerName: string;
  address: string;
  phone: string;
  customerNumber?: string;
  customerAddress?: string;
  serviceType: ServiceType;
  status: JobStatus;
  bookingId: string;
  roModel: string;
  time: string;
  closedDate: any; // Closed date for history
  bookedDate?: any;
  billing?: {
    serviceTitle: string;
    serviceComments: string;
    serviceFee: number;
    discount: number;
    totalAmount: number;
    paymentMethod: string;
    warranty: {
      fromDate: any;
      toDate: any;
    };
    spareParts: {
      partName: string;
      price: number;
    }[];
  };
  // Legacy fields (to be removed)
  spares: SparePart[];
  serviceFee: number;
  discount: number;
  title: string;
  comments: string;
  beforePhoto?: string;
  afterPhoto?: string;
  warrantyFrom?: any;
  warrantyTo?: any;
  paymentMethod?: 'Online' | 'Cash';
  amountPaid?: number;
  technician?: {
    name: string;
    phone: string;
    uid: string;
  };
}

interface UserProfile {
  name: string;
  phone: string;
  address: string;
  email: string;
  roModel?: string;
  role: string;
  createdAt?: any;
}

// --- Mock Data ---

const formatBookingDate = (dateValue: any) => {
  if (!dateValue) return "Not available";

  let date: Date;
  if (dateValue?.toDate) {
    date = dateValue.toDate();
  } else if (typeof dateValue === "string") {
    date = new Date(dateValue);
  } else if (dateValue instanceof Date) {
    date = dateValue;
  } else {
    return "Not available";
  }

  if (isNaN(date.getTime())) return "Not available";

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

const INITIAL_JOBS: Job[] = [
  {
    id: '1',
    customerName: 'Mathika',
    address: '#404 QA Street, Bangalore',
    phone: '9840011223',
    serviceType: 'Installation',
    status: 'Open',
    bookingId: 'RHY001',
    roModel: 'Kent Grand Plus',
    time: '10:30 AM',
    closedDate: '2026-03-24',
    spares: [],
    serviceFee: 0,
    discount: 0,
    title: '',
    comments: '',
  },
  {
    id: '2',
    customerName: 'Rajesh',
    address: '#12 Garden View, Bangalore',
    phone: '9003055667',
    serviceType: 'Service',
    status: 'In Process',
    bookingId: 'RHY002',
    roModel: 'AquaSure',
    time: '12:45 PM',
    closedDate: '2026-03-24',
    spares: [],
    serviceFee: 0,
    discount: 0,
    title: '',
    comments: '',
  },
];

const HISTORY_JOBS: Job[] = [
  {
    id: '100',
    customerName: 'Praveen Kumar',
    address: '#77 Tech Park, Bangalore',
    phone: '9884012345',
    serviceType: 'Re-installation',
    status: 'Closed',
    bookingId: 'RHY100',
    roModel: 'Pureit Copper',
    time: '02:00 PM',
    closedDate: '2026-03-12',
    spares: [
      { id: 's1', name: 'Sediment Filter', price: 450 },
      { id: 's2', name: 'Carbon Filter', price: 750 }
    ],
    serviceFee: 1200,
    discount: 200,
    title: 'Full System Overhaul',
    comments: 'Pressure verified. System working fine.',
    paymentMethod: 'Online',
    amountPaid: 2200
  },
  {
    id: '101',
    customerName: 'Anitha',
    address: '#55 Rose Villa, Bangalore',
    phone: '9000088776',
    serviceType: 'Service',
    status: 'Closed',
    bookingId: 'RHY101',
    roModel: 'Kent Prime',
    time: '11:00 AM',
    closedDate: '2026-03-10',
    spares: [],
    serviceFee: 450,
    discount: 0,
    title: 'Regular Maintenance',
    comments: 'Standard maintenance performed.',
    paymentMethod: 'Cash',
    amountPaid: 450
  }
];

const SPARE_OPTIONS = [
  "Sediment Filter",
  "Carbon Filter",
  "RO Membrane",
  "SMPS Adapter",
  "Float Valve",
  "Solenoid Valve",
  "Booster Pump",
  "Pre-Filter Housing"
];

// --- Components ---

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [justLoggedIn, setJustLoggedIn] = useState(false);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [view, setView] = useState<'jobs' | 'history' | 'detail' | 'billing' | 'payment'>('jobs');
  const [prevView, setPrevView] = useState<'jobs' | 'history' | 'detail' | 'billing' | 'payment'>('jobs');
  const [profile, setProfile] = useState<UserProfile>({
    name: 'Technician',
    phone: '',
    address: '',
    email: '',
    role: 'technician'
  });
  const [jobs, setJobs] = useState<Job[]>([]);
  const [history, setHistory] = useState<Job[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [selectedNotification, setSelectedNotification] = useState<any | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [tempProfile, setTempProfile] = useState<UserProfile>(profile);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isPaymentConfirmOpen, setIsPaymentConfirmOpen] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<{ method: 'Online' | 'Cash'; total: number } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Welcome Back Toast
  useEffect(() => {
    if (user && justLoggedIn) {
      showToast('Welcome Back!', 'success');
      setJustLoggedIn(false);
    }
  }, [user, justLoggedIn]);

  // Scroll to top on view change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          // Fetch user document from Firestore to verify existence and role
          const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
          
          // Check if this is a brand new user (signup)
          // On first signup, creationTime and lastSignInTime are usually identical
          const isNewUser = currentUser.metadata.creationTime === currentUser.metadata.lastSignInTime;

          if (!userDoc.exists()) {
            // If we are currently in the signup process, allow staying logged in
            if (isSigningUp || isNewUser) {
              setUser(currentUser);
            } else {
              await signOut(auth);
              showToast('User account does not exist. Please contact support.', 'error');
              setUser(null);
            }
          } else {
            const userData = userDoc.data();
            if (userData.role !== 'technician' && userData.role !== 'admin') {
              await signOut(auth);
              showToast('You are not authorized to access this application.', 'error');
              setUser(null);
            } else {
              setUser(currentUser);
            }
          }
        } catch (error) {
          console.error('Role validation error:', error);
          if ((error as any).code === 'permission-denied') {
            await signOut(auth);
            setUser(null);
          }
        }
      } else {
        setUser(null);
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, [isSigningUp]);

  // Firestore Listeners
  useEffect(() => {
    const migrateDateToClosedDate = async () => {
      if (!user || profile?.role !== 'admin') return;
      
      try {
        const bookingsRef = collection(db, 'bookings');
        const snapshot = await getDocs(bookingsRef);
        
        let migrationCount = 0;
        for (const docSnap of snapshot.docs) {
          const data = docSnap.data();
          if (data.date && !data.closedDate) {
            let timestampValue;
            if (typeof data.date === 'string') {
              const parsedDate = new Date(data.date);
              if (!isNaN(parsedDate.getTime())) {
                timestampValue = Timestamp.fromDate(parsedDate);
              } else {
                timestampValue = serverTimestamp();
              }
            } else {
              timestampValue = data.date;
            }
            
            await updateDoc(docSnap.ref, {
              closedDate: timestampValue,
              date: deleteField()
            });
            migrationCount++;
          }
        }
        if (migrationCount > 0) {
          console.log(`Migrated ${migrationCount} bookings from 'date' to 'closedDate' timestamp.`);
        }
      } catch (error) {
        console.error("Migration error:", error);
      }
    };

    if (user && profile?.role === 'admin') {
      migrateDateToClosedDate();
    }
  }, [user, profile]);

  useEffect(() => {
    if (!user) {
      setJobs([]);
      setHistory([]);
      setNotifications([]);
      return;
    }

    // Users Profile
    const profileRef = doc(db, 'users', user.uid);
    const unsubProfile = onSnapshot(profileRef, (docSnap) => {
      if (docSnap.exists()) {
        setProfile(docSnap.data() as UserProfile);
      }
    });

    // Active Jobs
    const jobsQuery = query(
      collection(db, 'bookings'),
      where('technician.uid', '==', user.uid),
      where('status', 'in', ['Open', 'In Process', 'InProcess'])
    );
    const unsubJobs = onSnapshot(jobsQuery, (snapshot) => {
      const jobsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Job));
      setJobs(jobsData);
    });

    // History Jobs
    const historyQuery = query(
      collection(db, 'bookings'),
      where('technician.uid', '==', user.uid),
      where('status', '==', 'Closed')
    );
    const unsubHistory = onSnapshot(historyQuery, (snapshot) => {
      const historyData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Job));
      setHistory(historyData);
    });

    // Notifications
    const notificationsQuery = query(
      collection(db, 'notifications'),
      where('technician.uid', '==', user.uid)
    );
    const unsubNotifications = onSnapshot(notificationsQuery, (snapshot) => {
      const notificationsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setNotifications(notificationsData);
    });

    return () => {
      unsubProfile();
      unsubJobs();
      unsubHistory();
      unsubNotifications();
    };
  }, [user]);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  useEffect(() => {
    if (isProfileModalOpen) {
      setTempProfile(profile);
    }
  }, [isProfileModalOpen, profile]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  const navigateTo = (newView: typeof view) => {
    setPrevView(view);
    setView(newView);
  };

  const goBack = () => {
    if (view === 'payment') {
      setView('billing');
    } else if (view === 'billing') {
      setView('detail');
    } else if (view === 'detail') {
      setView('jobs');
    } else {
      setView(prevView);
    }
  };

  const handleAction = async (action: () => void) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    await action();
    setIsSubmitting(false);
  };

  // Derived State
  const selectedJob = useMemo(() => {
    return jobs.find(j => j.id === selectedJobId) || history.find(j => j.id === selectedJobId);
  }, [selectedJobId, jobs, history]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return jobs.filter(j => 
      (j.customerName || '').toLowerCase().includes(q) || 
      (j.phone || '').includes(q) || 
      (j.bookingId || '').toLowerCase().includes(q)
    );
  }, [jobs, searchQuery]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return history.filter(j => 
      (j.customerName || '').toLowerCase().includes(q) || 
      (j.phone || '').includes(q) || 
      (j.bookingId || '').toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  // --- Handlers ---

  const clearNotification = async (id: string) => {
    try {
      // For simplicity, we'll just delete it from Firestore
      // In a real app, you might just mark it as cleared for the user
      const { deleteDoc } = await import('firebase/firestore');
      await deleteDoc(doc(db, 'notifications', id));
      setSelectedNotification(null);
      showToast('Notification cleared', 'success');
    } catch (error) {
      showToast('Failed to clear notification', 'error');
    }
  };

  const handleLogin = () => {
    // This will be handled by the LoginScreen component which will call signInWithEmailAndPassword
  };

  const handleLogout = () => {
    setIsLogoutConfirmOpen(true);
  };

  const confirmLogout = async () => {
    try {
      await signOut(auth);
      setView('jobs');
      setIsLogoutConfirmOpen(false);
      showToast('Logout successful', 'success');
    } catch (error) {
      showToast('Logout failed', 'error');
    }
  };

  const openNotifications = () => {
    if (notifications.length > 0) {
      setSelectedNotification(notifications[0]);
    } else {
      setSelectedNotification({ id: 'empty', title: 'No Notifications', message: 'You have no new notifications at this time.', time: 'Just now', read: true });
    }
  };

  const updateJob = async (updates: Partial<Job>) => {
    if (!selectedJobId) return;
    try {
      const jobRef = doc(db, 'bookings', selectedJobId);
      await updateDoc(jobRef, updates);
    } catch (error) {
      showToast('Failed to update job', 'error');
    }
  };

  const startWork = async () => {
    await updateJob({ status: 'InProcess' });
  };

  const completeJob = async (paymentMethod: 'Online' | 'Cash', amount: number) => {
    if (!selectedJob || !selectedJobId) return;
    try {
      const jobRef = doc(db, 'bookings', selectedJobId);
      
      // Ensure all billing fields are moved to the billing map
      const spares = selectedJob.billing?.spareParts || selectedJob.spares?.map(s => ({ partName: s.name, price: s.price })) || [];
      const serviceFee = selectedJob.billing?.serviceFee ?? selectedJob.serviceFee ?? 0;
      const discount = selectedJob.billing?.discount ?? selectedJob.discount ?? 0;
      const serviceTitle = selectedJob.billing?.serviceTitle || selectedJob.title || '';
      const serviceComments = selectedJob.billing?.serviceComments || selectedJob.comments || '';
      const warrantyFrom = selectedJob.billing?.warranty?.fromDate || selectedJob.warrantyFrom || null;
      const warrantyTo = selectedJob.billing?.warranty?.toDate || selectedJob.warrantyTo || null;

      await updateDoc(jobRef, {
        status: 'Closed',
        'billing.paymentMethod': paymentMethod,
        'billing.totalAmount': amount,
        'billing.serviceTitle': serviceTitle,
        'billing.serviceComments': serviceComments,
        'billing.serviceFee': serviceFee,
        'billing.discount': discount,
        'billing.spareParts': spares,
        'billing.warranty.fromDate': warrantyFrom,
        'billing.warranty.toDate': warrantyTo,
        
        // Remove legacy fields
        paymentMethod: deleteField(),
        amountPaid: deleteField(),
        serviceFee: deleteField(),
        discount: deleteField(),
        title: deleteField(),
        comments: deleteField(),
        spares: deleteField(),
        warrantyFrom: deleteField(),
        warrantyTo: deleteField(),
        
        closedDate: serverTimestamp()
      });
      setView('jobs');
      setSelectedJobId(null);
      showToast('Job completed and payment confirmed', 'success');
    } catch (error) {
      showToast('Failed to complete job', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] font-sans text-[#1A1C1E] safe-area-inset">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            onClick={() => setToast(null)}
            className="fixed inset-0 z-[100] flex items-start justify-center px-4 bg-black/5 pt-[70vh]"
          >
            <div 
              onClick={(e) => e.stopPropagation()}
              className={`px-6 py-4 rounded-[28px] shadow-2xl flex flex-col items-center gap-2 max-w-[240px] w-full text-center ${
              toast.type === 'success' ? 'bg-white text-green-600' : 'bg-white text-red-600'
            }`}>
              <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-1 ${
                toast.type === 'success' ? 'bg-green-50 text-green-500' : 'bg-red-50 text-red-500'
              }`}>
                {toast.type === 'success' ? <CheckCircle2 size={28} /> : <AlertCircle size={28} />}
              </div>
              <p className="text-sm font-black tracking-tight leading-tight">{toast.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!isAuthReady ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F7FA]">
          <Loader2 className="animate-spin text-blue-600" size={40} />
        </div>
      ) : !user ? (
        <LoginScreen onLogin={handleLogin} onLoginSuccess={() => setJustLoggedIn(true)} setIsSigningUp={setIsSigningUp} showToast={showToast} />
      ) : (
        <>
          {/* Header */}
      <header className="bg-[#1E293B] text-white pt-5 pb-3 px-4 rounded-b-[20px] shadow-lg sticky top-0 z-10">
        <div className="max-w-md mx-auto">
            <div className="flex justify-between items-start mb-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center text-xl font-bold shadow-inner">
                {profile.name[0]}
              </div>
              <div>
                <h2 className="font-bold text-lg flex items-center gap-1.5 leading-tight">
                  {profile.name}
                  <motion.button 
                    whileTap={{ scale: 0.9 }}
                    onClick={() => setIsProfileModalOpen(true)} 
                    className="p-1 hover:bg-white/10 rounded transition-colors"
                  >
                    <Edit3 size={14} className="text-blue-300" />
                  </motion.button>
                </h2>
                <p className="text-xs text-white/80 font-medium">{profile.phone}</p>
                <p className="text-[11px] text-white/60 line-clamp-1 max-w-[180px]">{profile.address}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <motion.button 
                whileTap={{ scale: 0.9 }}
                onClick={openNotifications}
                className="relative p-2.5 bg-white/10 hover:bg-white/20 rounded-full transition-all shadow-sm"
              >
                <Bell size={24} />
                {notifications.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 rounded-full border-2 border-[#1E293B] flex items-center justify-center text-[10px] font-bold">
                    {notifications.length}
                  </span>
                )}
              </motion.button>
              <motion.button 
                whileTap={{ scale: 0.9 }}
                onClick={handleLogout} 
                className="p-2.5 bg-white/10 hover:bg-white/20 rounded-full transition-all shadow-sm"
              >
                <LogOut size={24} />
              </motion.button>
            </div>
          </div>

          {view === 'jobs' || view === 'history' ? (
            <div className="flex gap-1.5 p-1 bg-white/10 rounded-xl">
              <motion.button 
                whileTap={{ scale: 0.98 }}
                onClick={() => { setView('jobs'); setSearchQuery(''); }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all ${view === 'jobs' ? 'bg-white text-[#1E293B] shadow-sm' : 'text-white/70 hover:text-white'}`}
              >
                Active Jobs
              </motion.button>
              <motion.button 
                whileTap={{ scale: 0.98 }}
                onClick={() => { setView('history'); setSearchQuery(''); }}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition-all ${view === 'history' ? 'bg-white text-[#1E293B] shadow-sm' : 'text-white/70 hover:text-white'}`}
              >
                History
              </motion.button>
            </div>
          ) : (
            <motion.button 
              whileTap={{ scale: 0.95 }}
              onClick={goBack}
              className="flex items-center gap-1.5 text-xs font-medium text-blue-300 hover:text-blue-200 transition-colors"
            >
              <ChevronLeft size={16} />
              {view === 'payment' ? 'Back to Billing' : 'Back'}
            </motion.button>
          )}
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-4 pb-20">
        <AnimatePresence mode="wait">
          {view === 'jobs' && (
            <motion.div 
              key="jobs"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <div className="relative mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="text" 
                  placeholder="Search by name or ID..."
                  className="w-full pl-12 pr-4 py-3 bg-white border-none rounded-2xl shadow-sm focus:ring-2 focus:ring-blue-500 transition-all outline-none"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-gray-800">Assigned Jobs ({filteredJobs.length})</h3>
              </div>

              <div className="space-y-3">
                {filteredJobs.map(job => (
                  <JobCard 
                    key={job.id} 
                    job={job} 
                    onClick={() => {
                      setSelectedJobId(job.id);
                      setView('detail');
                    }} 
                  />
                ))}
                {filteredJobs.length === 0 && (
                  <div className="text-center py-10 text-gray-500">
                    <Briefcase className="mx-auto mb-2 opacity-20" size={40} />
                    <p className="text-sm">No active jobs found</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'history' && (
            <motion.div 
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <div className="relative mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="text" 
                  placeholder="Search history..."
                  className="w-full pl-12 pr-4 py-3 bg-white border-none rounded-2xl shadow-sm focus:ring-2 focus:ring-blue-500 transition-all outline-none"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="space-y-3">
                {filteredHistory.map(job => (
                  <HistoryCard key={job.id} job={job} />
                ))}
                {filteredHistory.length === 0 && (
                  <div className="text-center py-10 text-gray-500">
                    <HistoryIcon className="mx-auto mb-2 opacity-20" size={40} />
                    <p className="text-sm">No history records found</p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {view === 'detail' && selectedJob && (
            <motion.div 
              key="detail"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <JobDetail 
                job={selectedJob} 
                onStart={() => handleAction(async () => {
                  await startWork();
                  setView('billing');
                })} 
                onGenerateBill={() => setView('billing')} 
                onBack={goBack}
                isSubmitting={isSubmitting}
                handleAction={handleAction}
              />
            </motion.div>
          )}

          {view === 'billing' && selectedJob && (
            <motion.div 
              key="billing"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <BillingForm 
                job={selectedJob} 
                onUpdate={updateJob} 
                onNext={() => {
                  if (selectedJob.serviceType === 'Installation' && (!selectedJob.billing?.warranty?.fromDate && !selectedJob.warrantyFrom)) {
                    const today = new Date().toISOString().split('T')[0];
                    const nextYear = new Date();
                    nextYear.setFullYear(nextYear.getFullYear() + 1);
                    const toDate = nextYear.toISOString().split('T')[0];
                    updateJob({
                      'billing.warranty.fromDate': today,
                      'billing.warranty.toDate': toDate,
                      warrantyFrom: deleteField(),
                      warrantyTo: deleteField()
                    } as any);
                  }
                  setView('payment');
                }} 
              />
            </motion.div>
          )}

          {view === 'payment' && selectedJob && (
            <motion.div 
              key="payment"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
            >
              <PaymentView 
                job={selectedJob} 
                onConfirm={(m, a) => {
                  setPendingPayment({ method: m, total: a });
                  setIsPaymentConfirmOpen(true);
                }}
                isSubmitting={isSubmitting}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Notification Detail Modal */}
      <AnimatePresence>
        {selectedNotification && (
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
            onClick={() => setSelectedNotification(null)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-sm rounded-[24px] overflow-hidden shadow-2xl"
            >
              <div className="bg-blue-600 p-4 text-white flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <Bell size={18} />
                  <h3 className="font-bold">Notifications</h3>
                </div>
                <div className="flex items-center gap-2">
                  {notifications.length > 0 && (
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      onClick={() => {
                        setNotifications([]);
                        setSelectedNotification(null);
                        showToast('All notifications cleared', 'success');
                      }}
                      className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2 py-1 rounded-lg hover:bg-white/30 transition-colors"
                    >
                      Clear All
                    </motion.button>
                  )}
                  <motion.button 
                    whileTap={{ scale: 0.9 }}
                    onClick={() => setSelectedNotification(null)} 
                    className="p-1 hover:bg-white/20 rounded-full"
                  >
                    <X size={18} />
                  </motion.button>
                </div>
              </div>
              <div className="p-6">
                <h4 className="text-lg font-black text-gray-900 mb-2">{selectedNotification.title}</h4>
                <p className="text-sm text-gray-600 leading-relaxed mb-4">{selectedNotification.message}</p>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{selectedNotification.time}</p>
                
                <div className="flex gap-3 mt-6">
                  <motion.button 
                    whileTap={{ scale: 0.95 }}
                    onClick={() => clearNotification(selectedNotification.id)}
                    className="flex-1 py-3 bg-red-50 text-red-600 rounded-xl font-bold text-sm border border-red-100"
                  >
                    Clear
                  </motion.button>
                  <motion.button 
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setSelectedNotification(null)}
                    className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-100"
                  >
                    Dismiss
                  </motion.button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isLogoutConfirmOpen && (
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setIsLogoutConfirmOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-xs rounded-[24px] p-6 shadow-2xl text-center"
            >
              <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4 text-red-500">
                <LogOut size={24} />
              </div>
              <h3 className="text-lg font-bold mb-2">Confirm Logout</h3>
              <p className="text-sm text-gray-500 mb-6">Are you sure you want to logout from your account?</p>
              <div className="flex gap-3">
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setIsLogoutConfirmOpen(false)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all"
                >
                  Cancel
                </motion.button>
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={confirmLogout}
                  className="flex-1 py-3 bg-red-500 text-white rounded-xl font-bold text-sm hover:bg-red-600 transition-all"
                >
                  Logout
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Profile Modal */}
      <AnimatePresence>
        {isProfileModalOpen && (
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setIsProfileModalOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-sm rounded-[20px] p-5 shadow-2xl"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-base font-bold">Edit Profile</h3>
                <motion.button 
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setIsProfileModalOpen(false)} 
                  className="p-1.5 hover:bg-gray-100 rounded-full"
                >
                  <X size={16} />
                </motion.button>
              </div>
              <div className="space-y-2.5">
                <div>
                  <label className="block text-[8px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Full Name</label>
                  <input 
                    type="text" 
                    className="w-full px-3 py-2 bg-gray-50 rounded-lg border-none focus:ring-2 focus:ring-blue-500 outline-none text-xs"
                    value={tempProfile.name}
                    onChange={(e) => setTempProfile(prev => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Phone Number</label>
                  <input 
                    type="tel" 
                    maxLength={10}
                    className="w-full px-3 py-2 bg-gray-50 rounded-lg border-none focus:ring-2 focus:ring-blue-500 outline-none text-xs"
                    value={tempProfile.phone}
                    onChange={(e) => setTempProfile(prev => ({ ...prev, phone: e.target.value.replace(/\D/g, '') }))}
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Address</label>
                  <textarea 
                    className="w-full px-3 py-2 bg-gray-50 rounded-lg border-none focus:ring-2 focus:ring-blue-500 outline-none resize-none text-xs"
                    rows={3}
                    value={tempProfile.address}
                    onChange={(e) => setTempProfile(prev => ({ ...prev, address: e.target.value }))}
                  />
                </div>
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  disabled={isSubmitting}
                  onClick={() => handleAction(async () => {
                    if (!tempProfile.phone || tempProfile.phone.length !== 10) {
                      showToast('Phone number must be 10 digits', 'error');
                      return;
                    }
                    if (!tempProfile.name) {
                      showToast('Name cannot be empty', 'error');
                      return;
                    }
                    if (!user) return;
                    
                    try {
                      const profileRef = doc(db, 'users', user.uid);
                      await updateDoc(profileRef, tempProfile as any);
                      setProfile(tempProfile);
                      setIsProfileModalOpen(false);
                      showToast('Profile updated successfully', 'success');
                    } catch (error) {
                      showToast('Failed to update profile', 'error');
                    }
                  })}
                  className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all mt-2 text-xs flex items-center justify-center gap-2"
                >
                  {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : 'Save Changes'}
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Navigation Toggle */}
      {(view === 'jobs' || view === 'history') && (
        <div className="fixed bottom-6 right-6 flex flex-col gap-3 z-40">
          <motion.button 
            whileTap={{ scale: 0.9 }}
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="w-12 h-12 bg-white shadow-xl rounded-full flex items-center justify-center text-blue-600 hover:bg-blue-50 transition-all border border-gray-100"
          >
            <ChevronUp size={24} />
          </motion.button>
          <motion.button 
            whileTap={{ scale: 0.9 }}
            onClick={() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })}
            className="w-12 h-12 bg-white shadow-xl rounded-full flex items-center justify-center text-blue-600 hover:bg-blue-50 transition-all border border-gray-100"
          >
            <ChevronDown size={24} />
          </motion.button>
        </div>
      )}

      {/* Payment Confirmation Modal */}
      <AnimatePresence>
        {isPaymentConfirmOpen && selectedJob && (
          <div 
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setIsPaymentConfirmOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-xs rounded-[24px] p-6 shadow-2xl text-center"
            >
              <div className="w-12 h-12 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-4 text-green-500">
                <CheckCircle2 size={24} />
              </div>
              <h3 className="text-lg font-bold mb-2">Confirm Payment</h3>
              <p className="text-sm text-gray-500 mb-6">Are you sure you have received the payment for this job?</p>
              
              <div className="flex gap-3">
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setIsPaymentConfirmOpen(false)}
                  className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-bold text-sm hover:bg-gray-200 transition-all"
                >
                  Cancel
                </motion.button>
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  onClick={() => {
                    if (pendingPayment) {
                      handleAction(() => completeJob(pendingPayment.method, pendingPayment.total));
                    }
                    setIsPaymentConfirmOpen(false);
                    setPendingPayment(null);
                  }}
                  id="confirm-payment-btn"
                  className="flex-1 py-3 bg-green-600 text-white rounded-xl font-bold text-sm hover:bg-green-700 transition-all"
                >
                  Confirm
                </motion.button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
        </>
      )}
    </div>
  );
}

// --- Sub-components ---

function LoginScreen({ onLogin, onLoginSuccess, setIsSigningUp, showToast }: { onLogin: () => void; onLoginSuccess: () => void; setIsSigningUp: (v: boolean) => void; showToast: (m: string, t?: 'success' | 'error') => void }) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(localStorage.getItem('rememberedEmail') || '');
  const [password, setPassword] = useState(localStorage.getItem('rememberedPassword') || '');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);

    try {
      if (mode === 'forgot') {
        const { sendPasswordResetEmail } = await import('firebase/auth');
        await sendPasswordResetEmail(auth, email);
        showToast('Reset email sent successfully', 'success');
        setMode('login');
      } else if (mode === 'signup') {
        if (email && name && password && phone) {
          if (phone.length !== 10) {
            showToast('Phone number must be 10 digits', 'error');
            setIsLoading(false);
            return;
          }
          if (password.length < 6) {
            showToast('Password must be at least 6 characters', 'error');
            setIsLoading(false);
            return;
          }
          
          const { createUserWithEmailAndPassword, updateProfile, signInWithEmailAndPassword } = await import('firebase/auth');
          const { doc, setDoc, getDoc, serverTimestamp } = await import('firebase/firestore');
          
          setIsSigningUp(true);
          let user;
          try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            user = userCredential.user;
          } catch (authError: any) {
            if (authError.code === 'auth/email-already-in-use') {
              // If email exists in Auth, check if Firestore doc is missing
              try {
                const loginCredential = await signInWithEmailAndPassword(auth, email, password);
                const existingUser = loginCredential.user;
                const userDoc = await getDoc(doc(db, 'users', existingUser.uid));
                
                if (!userDoc.exists()) {
                  // Firestore doc is missing, allow "re-signup"
                  user = existingUser;
                } else {
                  // Firestore doc exists, so account is truly in use
                  await signOut(auth); // Sign out since we logged in to check
                  throw authError;
                }
              } catch (loginError) {
                // If login fails (wrong password for existing account), throw original error
                throw authError;
              }
            } else {
              throw authError;
            }
          }
          
          if (user) {
            await updateProfile(user, { displayName: name });
            
            // Create user profile in Firestore
            await setDoc(doc(db, 'users', user.uid), {
              name,
              phone,
              email,
              address: '',
              role: 'technician',
              createdAt: serverTimestamp()
            });
            
            showToast('Account created successfully', 'success');
          }
          setIsSigningUp(false);
        } else {
          showToast('Please fill in all required fields', 'error');
        }
      } else {
        if (email && password) {
          if (password.length < 6) {
            showToast('Password must be at least 6 characters', 'error');
            setIsLoading(false);
            return;
          }
          const userCredential = await signInWithEmailAndPassword(auth, email, password);
          const user = userCredential.user;
          
          // Fetch user document from Firestore
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          
          if (!userDoc.exists()) {
            await signOut(auth);
            showToast('User account does not exist. Please contact support.', 'error');
            setIsLoading(false);
            return;
          }
          
          const userData = userDoc.data();
          if (userData.role !== 'technician') {
            await signOut(auth);
            showToast('You are not authorized to access this application.', 'error');
            setIsLoading(false);
            return;
          }

          localStorage.setItem('rememberedEmail', email);
          localStorage.setItem('rememberedPassword', password);
          onLoginSuccess();
        } else {
          showToast('Please fill in all required fields', 'error');
        }
      }
    } catch (error: any) {
      setIsSigningUp(false);
      console.error('Auth error:', error);
      let message = 'An error occurred. Please try again.';
      
      if (mode === 'login') {
        if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
          message = 'Invalid Email or Password';
        } else if (error.code === 'auth/invalid-email') {
          message = 'Invalid email address.';
        }
      } else if (mode === 'signup') {
        if (error.code === 'auth/email-already-in-use') {
          message = 'Email already exists. Please try logging in.';
        } else if (error.code === 'auth/weak-password') {
          message = 'Password is too weak.';
        } else if (error.code === 'auth/invalid-email') {
          message = 'Invalid email address.';
        }
      } else if (mode === 'forgot') {
        if (error.code === 'auth/user-not-found') {
          message = 'No account found with this email.';
        } else if (error.code === 'auth/invalid-email') {
          message = 'Invalid email address.';
        }
      }
      
      showToast(message, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex flex-col items-center justify-center p-6 safe-area-inset">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-blue-600 rounded-[22px] flex items-center justify-center mx-auto mb-3 shadow-xl shadow-blue-200">
            <Droplets className="text-white" size={32} />
          </div>
          <h1 className="text-2xl font-black text-gray-900 tracking-tight">Rhythm RO</h1>
          <p className="text-sm text-gray-500 font-medium">Technician Portal Pro</p>
        </div>

        <div className="bg-white p-6 rounded-[32px] shadow-xl shadow-gray-200/50">
          <h2 className="text-xl font-bold mb-6">
            {mode === 'signup' ? 'Create Account' : mode === 'forgot' ? 'Reset Password' : 'Login'}
          </h2>
          
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div className="relative">
                  <User className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input 
                    type="text" 
                    placeholder="Full Name" 
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-12 pr-4 py-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  />
                </div>
                <div className="relative">
                  <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input 
                    type="tel" 
                    placeholder="Phone Number (10 digits)" 
                    required
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    className="w-full pl-12 pr-4 py-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                  />
                </div>
              </>
            )}
            
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input 
                type="email" 
                placeholder="Email Address" 
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-12 pr-4 py-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
              />
            </div>

            {mode !== 'forgot' && (
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type={showPassword ? "text" : "password"} 
                  placeholder="Password" 
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-12 pr-12 py-4 bg-gray-50 rounded-2xl border-none focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm"
                />
                <motion.button 
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </motion.button>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex justify-end">
                <motion.button 
                  whileTap={{ scale: 0.95 }}
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-xs font-bold text-blue-600 hover:underline"
                >
                  Forgot Password?
                </motion.button>
              </div>
            )}

            <motion.button 
              whileTap={{ scale: 0.95 }}
              type="submit"
              disabled={isLoading}
              className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all text-sm flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <Loader2 className="animate-spin" size={20} />
              ) : (
                mode === 'signup' ? 'Sign Up' : mode === 'forgot' ? 'Send Reset Link' : 'Login to Dashboard'
              )}
            </motion.button>
          </form>
          
          <div className="text-center mt-6 space-y-2">
            <p className="text-sm text-gray-500">
              {mode === 'signup' ? 'Already have an account?' : mode === 'forgot' ? 'Remember your password?' : 'New Technician?'} {' '}
              <motion.button 
                whileTap={{ scale: 0.95 }}
                onClick={() => setMode(mode === 'signup' || mode === 'forgot' ? 'login' : 'signup')}
                className="text-blue-600 font-bold hover:underline"
              >
                {mode === 'signup' || mode === 'forgot' ? 'Login' : 'Sign Up'}
              </motion.button>
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

interface JobCardProps {
  key?: React.Key;
  job: Job;
  onClick: () => void;
}

function JobCard({ job, onClick }: JobCardProps) {
  const statusColors = {
    'Open': 'bg-blue-100 text-blue-600',
    'In Process': 'bg-orange-100 text-orange-600',
    'InProcess': 'bg-orange-100 text-orange-600',
    'Closed': 'bg-green-100 text-green-600'
  };

  const typeColors = {
    'Installation': 'bg-indigo-500',
    'Service': 'bg-rose-500',
    'Service request': 'bg-pink-500',
    'Repair': 'bg-red-500',
    'Re-installation': 'bg-pink-500',
    'Reinstallation': 'bg-pink-500',
    'Not specified': 'bg-gray-400'
  };

  return (
    <motion.button 
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      className="w-full bg-white p-4 rounded-2xl shadow-sm flex items-center gap-4 text-left group transition-all hover:shadow-md border border-transparent hover:border-blue-100"
    >
      <div className={`w-1.5 h-12 rounded-full ${typeColors[job.serviceType] || 'bg-gray-400'}`}></div>
      <div className="flex-1">
        <div className="mb-1.5">
          <h4 className="font-black text-sm text-gray-900 group-hover:text-blue-600 transition-colors leading-tight">{job.customerName}</h4>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[10px] font-bold">
            <span className="text-blue-600">{job.serviceType}</span>
            <span className="w-1 h-1 bg-gray-300 rounded-full"></span>
            <span className="font-mono bg-gray-100 px-1.5 rounded text-gray-600">{job.bookingId}</span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-gray-500 font-bold">
            <span>{job.time}</span>
            <span className="w-1 h-1 bg-gray-300 rounded-full"></span>
            <span className="text-gray-700">Booking date: {formatBookingDate(job.bookedDate || job.closedDate)}</span>
          </div>
        </div>
      </div>
      <div className="flex flex-col items-end gap-3">
        <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${statusColors[job.status]}`}>
          {job.status}
        </span>
        <ChevronRight size={18} className="text-gray-300 group-hover:text-blue-500 transition-colors" />
      </div>
    </motion.button>
  );
}

interface HistoryCardProps {
  key?: React.Key;
  job: Job;
}

function HistoryCard({ job }: HistoryCardProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="bg-white rounded-xl shadow-sm overflow-hidden">
      <motion.button 
        whileTap={{ scale: 0.98 }}
        onClick={() => setIsOpen(!isOpen)}
        className="w-full p-3.5 flex items-center gap-3 text-left"
      >
        <div className="w-7 h-7 bg-green-50 rounded-full flex items-center justify-center text-green-600">
          <CheckCircle2 size={14} />
        </div>
        <div className="flex-1">
          <div className="flex justify-between items-center mb-0.5">
            <h4 className="font-bold text-[13px] text-gray-900">{job.customerName}</h4>
            <span className="text-xs font-bold text-green-600">₹{job.billing?.totalAmount ?? job.amountPaid ?? 0}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-gray-500 font-bold">
            <span>{job.phone}</span>
            <span className="w-0.5 h-0.5 bg-gray-300 rounded-full"></span>
            <span className="font-mono">{job.bookingId}</span>
            <span className="w-0.5 h-0.5 bg-gray-300 rounded-full"></span>
            <span>Closed: {formatBookingDate(job.closedDate)}</span>
          </div>
        </div>
        <motion.div animate={{ rotate: isOpen ? 90 : 0 }}>
          <ChevronRight size={14} className="text-gray-300" />
        </motion.div>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div 
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden bg-gray-50 border-t border-gray-100"
          >
            <div className="p-4 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Booked Date</p>
                  <p className="font-medium">{formatBookingDate(job.bookedDate)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Service Type</p>
                  <p className="font-medium">{job.serviceType}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Payment</p>
                  <p className="font-medium">{job.billing?.paymentMethod || job.paymentMethod || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Booking ID</p>
                  <p className="font-medium font-mono">{job.bookingId}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Service Fee</p>
                  <p className="font-medium">₹{job.billing?.serviceFee ?? job.serviceFee ?? 0}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Discount</p>
                  <p className="font-medium">₹{job.billing?.discount ?? job.discount ?? 0}</p>
                </div>
              </div>
              <div>
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Spare Parts</p>
                <div className="space-y-1">
                  {(job.billing?.spareParts || job.spares || []).length > 0 
                    ? (job.billing?.spareParts || job.spares || []).map((s: any, i: number) => (
                        <div key={i} className="flex justify-between font-medium">
                          <span>{s.partName || s.name}</span>
                          <span>₹{s.price}</span>
                        </div>
                      ))
                    : <p className="font-medium">None</p>}
                </div>
              </div>
              <div>
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Service Title</p>
                <p className="font-medium">{job.billing?.serviceTitle || job.title || 'N/A'}</p>
              </div>
              <div>
                <p className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Comments</p>
                <p className="text-gray-600 italic">"{job.billing?.serviceComments || job.comments || 'No comments'}"</p>
              </div>
              {job.serviceType === 'Installation' && (job.billing?.warranty?.fromDate || job.billing?.warranty?.toDate || job.warrantyFrom || job.warrantyTo) && (
                <div className="p-2 bg-blue-50 rounded-lg border border-blue-100">
                  <p className="text-[9px] font-bold text-blue-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <ShieldCheck size={10} />
                    Warranty Details
                  </p>
                  <div className="flex justify-between text-[10px] font-bold text-blue-700">
                    <span>From: {formatBookingDate(job.billing?.warranty?.fromDate || job.warrantyFrom)}</span>
                    <span>To: {formatBookingDate(job.billing?.warranty?.toDate || job.warrantyTo)}</span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function JobDetail({ job, onStart, onGenerateBill, onBack, isSubmitting, handleAction }: { job: Job, onStart: () => void, onGenerateBill: () => void, onBack: () => void, isSubmitting: boolean, handleAction: (a: () => void) => void }) {
  return (
    <div className="space-y-3">
      <motion.button 
        whileTap={{ scale: 0.95 }}
        onClick={onBack}
        className="flex items-center gap-1.5 text-xs font-bold text-gray-500 hover:text-blue-600 transition-colors mb-2"
      >
        <ChevronLeft size={16} />
        Back to Jobs
      </motion.button>
      <div className="bg-white p-5 rounded-[20px] shadow-sm">
        <div className="flex justify-between items-start mb-4">
          <div>
            <h3 className="text-lg font-black text-gray-900 mb-0.5">{job.customerName}</h3>
            <span className={`text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${job.status === 'Open' ? 'bg-blue-100 text-blue-600' : 'bg-orange-100 text-orange-600'}`}>
              {job.status}
            </span>
          </div>
          <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center text-blue-600">
            <Briefcase size={18} />
          </div>
        </div>

        {job.technician?.name && (
          <div className="mb-5 p-3.5 bg-blue-50/50 rounded-2xl border border-blue-100 flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center text-white shadow-sm">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-[9px] font-bold text-blue-400 uppercase tracking-wider">Assigned Technician</p>
              <p className="text-sm font-black text-blue-900">{job.technician.name}</p>
              <p className="text-[10px] font-bold text-blue-600">{job.technician.phone}</p>
            </div>
          </div>
        )}

        <div className="space-y-2.5 mb-5">
          <motion.a 
            whileTap={job.customerNumber || job.phone ? { scale: 0.98 } : {}}
            href={job.customerNumber || job.phone ? `tel:${job.customerNumber || job.phone}` : undefined} 
            className={`flex items-center gap-2.5 p-2.5 rounded-xl transition-colors group ${job.customerNumber || job.phone ? 'bg-gray-50 hover:bg-blue-50' : 'bg-gray-100 opacity-50 cursor-not-allowed'}`}
            onClick={(e) => { if (!(job.customerNumber || job.phone)) e.preventDefault(); }}
          >
            <div className={`w-7 h-7 bg-white rounded-lg flex items-center justify-center shadow-sm transition-all ${job.customerNumber || job.phone ? 'text-blue-500 group-hover:bg-blue-500 group-hover:text-white' : 'text-gray-400'}`}>
              <Phone size={14} />
            </div>
            <div>
              <p className="text-[8px] font-bold text-gray-400 uppercase tracking-wider">Phone</p>
              <p className="text-xs font-bold text-gray-700">{job.customerNumber || job.phone || 'Not available'}</p>
            </div>
          </motion.a>

          <motion.a 
            whileTap={job.customerAddress || job.address ? { scale: 0.98 } : {}}
            href={job.customerAddress || job.address ? `https://maps.google.com/?q=${encodeURIComponent(job.customerAddress || job.address)}` : undefined} 
            target="_blank" 
            className={`flex items-center gap-2.5 p-2.5 rounded-xl transition-colors group ${job.customerAddress || job.address ? 'bg-gray-50 hover:bg-red-50' : 'bg-gray-100 opacity-50 cursor-not-allowed'}`}
            onClick={(e) => { if (!(job.customerAddress || job.address)) e.preventDefault(); }}
          >
            <div className={`w-7 h-7 bg-white rounded-lg flex items-center justify-center shadow-sm transition-all ${job.customerAddress || job.address ? 'text-red-500 group-hover:bg-red-500 group-hover:text-white' : 'text-gray-400'}`}>
              <MapPin size={14} />
            </div>
            <div>
              <p className="text-[8px] font-bold text-gray-400 uppercase tracking-wider">Address</p>
              <p className="text-xs font-bold text-gray-700 line-clamp-1">{job.customerAddress || job.address || 'Not available'}</p>
            </div>
          </motion.a>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-2.5 bg-gray-50 rounded-xl">
              <div className="flex items-center gap-1.5 text-gray-400 mb-0.5">
                <Scan size={10} />
                <p className="text-[8px] font-bold uppercase tracking-wider">Booking ID</p>
              </div>
              <p className="text-xs font-bold text-gray-700 font-mono">{job.bookingId}</p>
            </div>
            <div className="p-2.5 bg-gray-50 rounded-xl">
              <div className="flex items-center gap-1.5 text-gray-400 mb-0.5">
                <Droplets size={10} />
                <p className="text-[8px] font-bold uppercase tracking-wider">RO Model</p>
              </div>
              <p className="text-xs font-bold text-gray-700">{job.roModel || 'Not specified'}</p>
            </div>
          </div>
        </div>

        <div className="border-t border-gray-100 pt-4">
          <p className="text-[8px] font-bold text-gray-400 uppercase tracking-wider mb-0.5">Service Type</p>
          <p className="text-sm font-bold text-gray-800 mb-5">{job.serviceType}</p>

          {job.status === 'Open' ? (
            <motion.button 
              whileTap={{ scale: 0.95 }}
              disabled={isSubmitting}
              onClick={() => handleAction(onStart)}
              className="w-full py-3.5 bg-orange-500 text-white rounded-xl font-black uppercase tracking-widest shadow-lg shadow-orange-200 hover:bg-orange-600 transition-all text-xs flex items-center justify-center gap-2"
            >
              {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : 'Start Work'}
            </motion.button>
          ) : (job.status === 'In Process' || job.status === 'InProcess') ? (
            <motion.button 
              whileTap={{ scale: 0.95 }}
              onClick={onGenerateBill}
              className="w-full py-3.5 bg-green-600 text-white rounded-xl font-black uppercase tracking-widest shadow-lg shadow-green-200 hover:bg-green-700 transition-all text-xs"
            >
              Generate Billing
            </motion.button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function BillingForm({ job, onUpdate, onNext }: { job: Job, onUpdate: (u: Partial<Job>) => void, onNext: () => void }) {
  const [spareInput, setSpareInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [showValidationError, setShowValidationError] = useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);

  // Set default warranty dates if not present
  useEffect(() => {
    if (job.serviceType === 'Installation' && !job.billing?.warranty?.fromDate && !job.warrantyFrom) {
      const today = new Date().toISOString().split('T')[0];
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      const toDate = nextYear.toISOString().split('T')[0];
      onUpdate({ 
        'billing.warranty.fromDate': today,
        'billing.warranty.toDate': toDate,
        warrantyFrom: deleteField(),
        warrantyTo: deleteField()
      } as any);
    }
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const addSpare = (name: string, price: number) => {
    if (!name) return;
    const newSpare = { partName: name, price };
    const currentSpares = job.billing?.spareParts || [];
    onUpdate({ 
      'billing.spareParts': [...currentSpares, newSpare],
      spares: deleteField()
    } as any);
    setSpareInput('');
    setPriceInput('');
    setShowDropdown(false);
  };

  const removeSpare = (partName: string) => {
    const currentSpares = job.billing?.spareParts || [];
    onUpdate({ 
      'billing.spareParts': currentSpares.filter(s => s.partName !== partName),
      spares: deleteField()
    } as any);
  };

  const spares = job.billing?.spareParts || [];
  const serviceFee = job.billing?.serviceFee ?? job.serviceFee ?? 0;
  const discount = job.billing?.discount ?? job.discount ?? 0;
  const subtotal = spares.reduce((sum, s) => sum + (Number(s.price) || 0), 0);
  const total = Math.max(0, subtotal + (Number(serviceFee) || 0) - (Number(discount) || 0));

  return (
    <div className="space-y-3">
      <div className="bg-white p-5 rounded-[20px] shadow-sm">
        <h3 className="text-base font-black mb-4 flex items-center gap-2">
          <Receipt className="text-blue-500" size={18} />
          Service Billing
        </h3>

        <div className="space-y-4">
          {/* Spares Input */}
          <div className="relative" ref={dropdownRef}>
            <label className="block text-[10px] font-black text-gray-900 uppercase tracking-wider mb-1.5">Add Spare Parts</label>
            <div className="flex gap-1.5">
              <div className="flex-1 relative">
                <input 
                  type="text" 
                  placeholder="Part name..."
                  className="w-full px-4 py-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 outline-none text-sm shadow-sm"
                  value={spareInput}
                  onFocus={() => setShowDropdown(true)}
                  onChange={(e) => setSpareInput(e.target.value)}
                />
                {showDropdown && (
                  <div className="absolute top-full left-0 right-0 mt-1.5 bg-white rounded-lg shadow-xl border border-gray-100 z-20 max-h-36 overflow-y-auto">
                    {SPARE_OPTIONS.filter(o => o.toLowerCase().includes(spareInput.toLowerCase())).map(opt => (
                      <motion.button 
                        whileTap={{ scale: 0.98 }}
                        key={opt}
                        className="w-full px-3 py-2 text-left text-[11px] hover:bg-blue-50 transition-colors border-b border-gray-50 last:border-none"
                        onClick={() => {
                          setSpareInput(opt);
                          setShowDropdown(false);
                        }}
                      >
                        {opt}
                      </motion.button>
                    ))}
                    {spareInput && !SPARE_OPTIONS.includes(spareInput) && (
                      <motion.button 
                        whileTap={{ scale: 0.98 }}
                        className="w-full px-3 py-2 text-left text-[11px] text-blue-600 font-bold hover:bg-blue-50"
                        onClick={() => setShowDropdown(false)}
                      >
                        + Add "{spareInput}"
                      </motion.button>
                    )}
                  </div>
                )}
              </div>
              <input 
                type="number" 
                placeholder="₹"
                min="0"
                className="w-28 px-3 py-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 outline-none text-sm shadow-sm font-black"
                value={priceInput || ''}
                onChange={(e) => {
                  const val = parseInt(e.target.value);
                  if (val >= 0 || e.target.value === '') {
                    setPriceInput(e.target.value);
                  }
                }}
              />
              <motion.button 
                whileTap={{ scale: 0.9 }}
                onClick={() => addSpare(spareInput, Math.max(0, parseInt(priceInput) || 0))}
                className="p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-all shadow-md"
              >
                <Plus size={20} />
              </motion.button>
            </div>
          </div>

          {/* Spares List */}
          <div className="space-y-1">
            {spares.map((spare, idx) => (
              <div key={idx} className="flex justify-between items-center p-2 bg-gray-50 rounded-lg">
                <span className="text-[11px] font-medium">{spare.partName}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold">₹{spare.price}</span>
                  <motion.button 
                    whileTap={{ scale: 0.8 }}
                    onClick={() => removeSpare(spare.partName)} 
                    className="text-red-400 hover:text-red-600"
                  >
                    <X size={12} />
                  </motion.button>
                </div>
              </div>
            ))}
          </div>

          {/* Fees & Discounts */}
          <div className="pt-2.5 border-t border-gray-100 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs text-gray-600 font-black uppercase tracking-wider">Service Fee</span>
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-400 font-bold">₹</span>
                <input 
                  type="number" 
                  min="0"
                  className="w-28 px-3 py-3 bg-gray-50 rounded-xl text-right font-black outline-none focus:ring-2 focus:ring-blue-500 text-sm shadow-sm"
                  value={serviceFee || ''}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    onUpdate({ 
                      'billing.serviceFee': Math.max(0, val || 0),
                      serviceFee: deleteField()
                    } as any);
                  }}
                />
              </div>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-xs text-gray-600 font-black uppercase tracking-wider">Discount</span>
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-400 font-bold">₹</span>
                <input 
                  type="number" 
                  min="0"
                  className="w-28 px-3 py-3 bg-gray-50 rounded-xl text-right font-black outline-none focus:ring-2 focus:ring-blue-500 text-sm shadow-sm"
                  value={discount || ''}
                  onChange={(e) => {
                    const val = parseInt(e.target.value);
                    onUpdate({ 
                      'billing.discount': Math.max(0, val || 0),
                      discount: deleteField()
                    } as any);
                  }}
                />
              </div>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-sm font-black text-gray-900">Total</span>
              <span className="text-lg font-black text-blue-600">₹{total}</span>
            </div>
          </div>

          {/* Warranty Section */}
          {job.serviceType === 'Installation' && (
            <div className="p-2.5 bg-blue-50 rounded-xl border border-blue-100">
              <div className="flex items-center gap-1.5 text-blue-600 mb-1.5">
                <ShieldCheck size={14} />
                <span className="text-[8px] font-black uppercase tracking-widest">Warranty Registration</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[7px] font-bold text-blue-400 uppercase mb-0.5">From</label>
                  <input 
                    type="date" 
                    className={`w-full px-1.5 py-1 bg-white rounded text-[9px] outline-none transition-all ${
                      !(job.billing?.warranty?.fromDate || job.warrantyFrom)
                        ? 'border border-red-500 ring-1 ring-red-500'
                        : 'border-none'
                    }`}
                    value={job.billing?.warranty?.fromDate || job.warrantyFrom || ''}
                    onChange={(e) => {
                      onUpdate({ 
                        'billing.warranty.fromDate': e.target.value,
                        warrantyFrom: deleteField()
                      } as any);
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[7px] font-bold text-blue-400 uppercase mb-0.5">To</label>
                  <input 
                    type="date" 
                    className={`w-full px-1.5 py-1 bg-white rounded text-[9px] outline-none transition-all ${
                      !(job.billing?.warranty?.toDate || job.warrantyTo)
                        ? 'border border-red-500 ring-1 ring-red-500'
                        : 'border-none'
                    }`}
                    value={job.billing?.warranty?.toDate || job.warrantyTo || ''}
                    onChange={(e) => onUpdate({ 
                      'billing.warranty.toDate': e.target.value,
                      warrantyTo: deleteField()
                    } as any)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Photos */}
          <div>
            <label className="block text-[8px] font-bold text-gray-400 uppercase tracking-wider mb-1">Photos</label>
            <div className="flex gap-2">
              <motion.button 
                whileTap={{ scale: 0.95 }}
                className="flex-1 aspect-square bg-gray-50 rounded-lg border-2 border-dashed border-gray-200 flex flex-col items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-400 transition-all"
              >
                <Camera size={16} className="mb-0.5" />
                <span className="text-[7px] font-bold uppercase">Before</span>
              </motion.button>
              <motion.button 
                whileTap={{ scale: 0.95 }}
                className="flex-1 aspect-square bg-gray-50 rounded-lg border-2 border-dashed border-gray-200 flex flex-col items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-400 transition-all"
              >
                <Camera size={16} className="mb-0.5" />
                <span className="text-[7px] font-bold uppercase">After</span>
              </motion.button>
            </div>
          </div>

          <div className="space-y-3">
            {showValidationError && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-2 bg-red-50 text-red-600 text-[10px] font-bold rounded-lg border border-red-100 text-center"
              >
                Please select both From and To dates for Warranty.
              </motion.div>
            )}
            <div>
              <label className="block text-[10px] font-black text-gray-900 uppercase tracking-wider mb-1.5">Service Title</label>
              <textarea 
                className="w-full px-3 py-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm shadow-sm"
                rows={2}
                placeholder="e.g. RO Service, Filter Change..."
                value={job.billing?.serviceTitle || job.title || ''}
                onChange={(e) => onUpdate({ 
                  'billing.serviceTitle': e.target.value,
                  title: deleteField()
                } as any)}
              />
            </div>
            <div>
              <label className="block text-[10px] font-black text-gray-900 uppercase tracking-wider mb-1.5">Service Comments</label>
              <textarea 
                className="w-full px-3 py-3 bg-gray-50 rounded-xl border-none focus:ring-2 focus:ring-blue-500 outline-none resize-none text-sm shadow-sm"
                rows={4}
                placeholder="Notes..."
                value={job.billing?.serviceComments || job.comments || ''}
                onChange={(e) => onUpdate({ 
                  'billing.serviceComments': e.target.value,
                  comments: deleteField()
                } as any)}
              />
            </div>
          </div>

          <motion.button 
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              if (job.serviceType === 'Installation') {
                const fromDate = job.billing?.warranty?.fromDate || job.warrantyFrom;
                const toDate = job.billing?.warranty?.toDate || job.warrantyTo;
                
                if (!fromDate || !toDate) {
                  setShowValidationError(true);
                  return;
                }
              }
              setShowValidationError(false);
              onNext();
            }}
            className="w-full py-3.5 bg-blue-600 text-white rounded-xl font-black uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all active:scale-95 text-xs"
          >
            Review & Pay
          </motion.button>
        </div>
      </div>
    </div>
  );
}

function PaymentView({ job, onConfirm, isSubmitting }: { job: Job, onConfirm: (m: 'Online' | 'Cash', a: number) => void, isSubmitting: boolean }) {
  const [method, setMethod] = useState<'Online' | 'Cash' | null>(null);
  const spares = job.billing?.spareParts || [];
  const serviceFee = job.billing?.serviceFee ?? job.serviceFee ?? 0;
  const discount = job.billing?.discount ?? job.discount ?? 0;
  const subtotal = spares.reduce((sum, s) => sum + (Number(s.price) || 0), 0);
  const total = Math.max(0, subtotal + (Number(serviceFee) || 0) - (Number(discount) || 0));

  return (
    <div className="space-y-3">
      <div className="bg-white p-5 rounded-[20px] shadow-sm text-center">
        <h3 className="text-base font-black mb-1">Select Payment Method</h3>
        <p className="text-gray-400 text-[11px] mb-5">Total amount: <span className="text-blue-600 font-black">₹{total}</span></p>

        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <motion.button 
            whileTap={{ scale: 0.95 }}
            onClick={() => setMethod('Online')}
            className={`p-3.5 rounded-xl border-2 transition-all flex flex-col items-center gap-1.5 ${method === 'Online' ? 'border-blue-500 bg-blue-50 text-blue-600' : 'border-gray-100 hover:border-blue-200'}`}
          >
            <QrCode size={20} />
            <span className="font-bold text-xs">QR Code</span>
          </motion.button>
          <motion.button 
            whileTap={{ scale: 0.95 }}
            onClick={() => setMethod('Cash')}
            className={`p-3.5 rounded-xl border-2 transition-all flex flex-col items-center gap-1.5 ${method === 'Cash' ? 'border-green-500 bg-green-50 text-green-600' : 'border-gray-100 hover:border-green-200'}`}
          >
            <Banknote size={20} />
            <span className="font-bold text-xs">Cash</span>
          </motion.button>
        </div>

        <AnimatePresence>
          {method === 'Online' && (
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mb-5"
            >
              <div className="w-56 h-auto bg-white rounded-2xl mx-auto mb-3 flex flex-col items-center justify-center border-4 border-blue-500 shadow-xl overflow-hidden">
                <img 
                  src="https://i.ibb.co/XfXkXfX/phonepe-qr.jpg" 
                  alt="PhonePe QR"
                  className="w-full h-auto"
                  onError={(e) => {
                    // Fallback to generated QR if image fails
                    e.currentTarget.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=RhythmRO_${job.bookingId}_${total}`;
                  }}
                />
              </div>
              <div className="flex items-center justify-center gap-2 text-blue-600 font-black text-sm mb-1">
                <Scan size={16} />
                <span>SCAN & PAY</span>
              </div>
              <p className="text-[10px] text-gray-400 font-medium">Accepts all UPI apps (GPay, PhonePe, etc.)</p>
            </motion.div>
          )}

          {method === 'Cash' && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-5 p-3.5 bg-green-50 rounded-xl border border-green-100"
            >
              <p className="text-[11px] font-bold text-green-700 mb-0.5">Collect Cash</p>
              <p className="text-xl font-black text-green-600">₹{total}</p>
            </motion.div>
          )}
        </AnimatePresence>

          <motion.button 
            whileTap={{ scale: 0.95 }}
            disabled={!method || isSubmitting}
            onClick={() => method && onConfirm(method, total)}
            className={`w-full py-3.5 rounded-xl font-black uppercase tracking-widest transition-all active:scale-95 text-xs flex items-center justify-center gap-2 ${method ? 'bg-blue-600 text-white shadow-lg shadow-blue-200 hover:bg-blue-700' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
          >
            {isSubmitting ? <Loader2 className="animate-spin" size={16} /> : 'Confirm Payment'}
          </motion.button>
      </div>
    </div>
  );
}
