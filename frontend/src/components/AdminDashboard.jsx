import { useState, useEffect, Fragment } from 'react';
import { useAuth } from '../context/AuthContext';
import Header from './Header';
import AdminPhysicalCertificates from './AdminPhysicalCertificates';
import AdminCertificateFees from './AdminCertificateFees';

import toast from 'react-hot-toast';
import { 
  UsersIcon, 
  CloudArrowUpIcon, 
  DocumentTextIcon, 
  CheckBadgeIcon,
  ArrowLeftOnRectangleIcon,
  XMarkIcon,
  TrashIcon,
  EyeIcon,
  PhotoIcon,
  MagnifyingGlassIcon,
  LockClosedIcon,
  BanknotesIcon
} from '@heroicons/react/24/outline';
import { processSignatureImage } from '../utils/signatureUtils';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const NavItem = ({ icon: Icon, label, active, onClick, count }) => (
  <button
    onClick={onClick}
    aria-current={active ? 'page' : undefined}
    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
      active ? 'bg-white/15 text-white' : 'text-[#dbe3ed] hover:bg-white/10 hover:text-white'
    }`}
  >
    <Icon className="w-4 h-4 shrink-0" />
    <span>{label}</span>
    {count > 0 && (
      <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full leading-none ${active ? 'bg-white text-[#002147]' : 'bg-white/15 text-white'}`}>
        {count}
      </span>
    )}
  </button>
);

const formatDisplayResultDate = (str) => {
  if (!str) return '';
  const s = String(str).trim();
  if (/^\d{5}$/.test(s)) {
    const num = parseInt(s, 10);
    const d = new Date(Math.round((num - 25569) * 864e5));
    if (!isNaN(d.getTime())) {
      const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const day = String(d.getUTCDate()).padStart(2, '0');
      const monthName = months[d.getUTCMonth()];
      const year = d.getUTCFullYear();
      return `${day} ${monthName} ${year}`;
    }
  }
  return s;
};

const AdminDashboard = () => {
  const { adminUser: user, logoutAdmin: logout } = useAuth();
  const [activeTab, setActiveTab] = useState('upload');
  
  // Existing state
  const [file, setFile] = useState(null);
  const [subject, setSubject] = useState('');
  const [draftBatches, setDraftBatches] = useState([]);
  const [pendingBatches, setPendingBatches] = useState([]);
  const [approvedBatches, setApprovedBatches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [isRegisterOpen, setIsRegisterOpen] = useState(true);
  const [currentBatch, setCurrentBatch] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [selectedResultIds, setSelectedResultIds] = useState([]);
  const [isDeletingSelected, setIsDeletingSelected] = useState(false);
  const [newTeacher, setNewTeacher] = useState({ name: '', email: '', password: '' });
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [students, setStudents] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhotoBatch, setSelectedPhotoBatch] = useState(null);
  const [publishedFilter, setPublishedFilter] = useState('all');

  // Diploma flow states
  const [activeFlow, setActiveFlow] = useState('results');
  const [diplomaFile, setDiplomaFile] = useState(null);
  const [diplomasList, setDiplomasList] = useState([]);
  const [diplomaUploadResult, setDiplomaUploadResult] = useState(null);
  const [previewProgramme, setPreviewProgramme] = useState(null);
  const [selectedDiplomaIds, setSelectedDiplomaIds] = useState([]);
  const [isDeletingDiplomas, setIsDeletingDiplomas] = useState(false);
  const [activeDiplomaTab, setActiveDiplomaTab] = useState('upload_diploma');
  const [diplomaProgrammeName, setDiplomaProgrammeName] = useState('');

  const [activeResultUploadTab, setActiveResultUploadTab] = useState('upload_records');
  const [activeCertSignatures, setActiveCertSignatures] = useState([]);
  const [certSignatureFile, setCertSignatureFile] = useState(null);
  const [certSignatureRole, setCertSignatureRole] = useState('O.S.D. (Examination)');
  const [authLabelInput, setAuthLabelInput] = useState('O.S.D. (Examination)');
  const [controllerLabelInput, setControllerLabelInput] = useState('Controller of Examination');

  const [physicalApplications, setPhysicalApplications] = useState([]);
  const newPhysicalCount = physicalApplications.filter(a => a.status === 'paid').length;

  const [activeSignature, setActiveSignature] = useState(null);
  const [signatureFile, setSignatureFile] = useState(null);
  const [signatoryLabel, setSignatoryLabel] = useState('Controller of Examination');

  useEffect(() => {
    fetchTeachers();
    fetchDraftBatches();
    fetchPendingBatches();
    fetchApprovedBatches();
    fetchStudents();
    fetchDiplomas();
    fetchActiveSignature();
    fetchActiveCertSignature();
    fetchPhysicalApplications();
  }, []);

  const fetchPhysicalApplications = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/physical-certificates`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPhysicalApplications(await res.json());
    } catch (err) {
      console.error('Error fetching physical certificate applications:', err);
      toast.error('Failed to fetch certificate applications', { id: 'physical-fetch' });
    }
  };

  const fetchActiveCertSignature = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/signature`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setActiveCertSignatures(data || []);
      }
    } catch (err) {
      console.error('Error fetching cert signature:', err);
    }
  };

  const fetchActiveSignature = async () => {
    try {
      const res = await fetch(`${API_URL}/api/diplomas/active-signature`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setActiveSignature(data);
        if (data) {
          setSignatoryLabel(data.signatoryLabel);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    import('socket.io-client').then(({ io }) => {
      const socket = io(API_URL);
      socket.on('data_updated', () => {
        fetchTeachers();
        fetchDraftBatches();
        fetchPendingBatches();
        fetchApprovedBatches();
        fetchStudents();
        fetchDiplomas();
        fetchActiveSignature();
        fetchPhysicalApplications();
      });
      socket.on('physical_certificate_paid', () => {
        toast.success('New certificate application received', { id: 'physical-paid', duration: 10000 });
        fetchPhysicalApplications();
      });
      return () => socket.disconnect();
    });
  }, []);

  const fetchDiplomas = async () => {
    try {
      const res = await fetch(`${API_URL}/api/diplomas/list`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setDiplomasList(data);
      }
    } catch (err) {
      toast.error('Failed to fetch diploma certificates');
    }
  };

  const handleDiplomaUploadSubmit = async (e) => {
    e.preventDefault();
    if (!diplomaFile) {
      toast.error('Please select a file');
      return;
    }
    if (!diplomaProgrammeName.trim()) {
      toast.error('Please enter a Programme Name');
      return;
    }
    const formData = new FormData();
    formData.append('file', diplomaFile);
    formData.append('programmeName', diplomaProgrammeName.trim());

    const loadingToast = toast.loading('Uploading and processing diplomas...');
    try {
      const res = await fetch(`${API_URL}/api/diplomas/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
        body: formData
      });
      const data = await res.json();
      toast.dismiss(loadingToast);
      if (res.ok) {
        toast.success(data.message || 'Upload processed successfully');
        setDiplomaUploadResult(data);
        setDiplomaFile(null);
        setDiplomaProgrammeName('');
        fetchDiplomas();
      } else {
        toast.error(data.message || 'Upload failed');
      }
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error('Failed to upload file');
    }
  };

  const handleDeleteDiploma = async (id) => {
    if (!window.confirm('Are you sure you want to delete this diploma certificate?')) return;
    try {
      const res = await fetch(`${API_URL}/api/diplomas/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (res.ok) {
        toast.success('Certificate deleted');
        fetchDiplomas();
      } else {
        const data = await res.json();
        toast.error(data.message);
      }
    } catch (err) {
      toast.error('Delete failed');
    }
  };

  const handleCertSignatureUploadSubmit = async (e) => {
    e.preventDefault();
    if (!certSignatureFile) {
      toast.error('Please select a signature image to upload.');
      return;
    }
    const cleanFile = await processSignatureImage(certSignatureFile);
    const formData = new FormData();
    formData.append('file', cleanFile);
    formData.append('role', certSignatureRole);
    const labelToSend = certSignatureRole === 'O.S.D. (Examination)' ? authLabelInput : controllerLabelInput;
    if (labelToSend.trim()) {
      formData.append('signatoryLabel', labelToSend.trim());
    }

    try {
      const res = await fetch(`${API_URL}/api/admin/signature`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
        body: formData
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Certificate Signature uploaded and activated!');
        fetchActiveCertSignature();
        setCertSignatureFile(null);
      } else {
        toast.error(data.message || 'Signature upload failed');
      }
    } catch (error) {
      toast.error('Error uploading signature');
    }
  };

  const handleResetSignatureSnapshots = async () => {
    if (!window.confirm(
      'This will update ALL existing certificates to use the currently active OSD and Controller signatures.\n\nProceed?'
    )) return;
    const loading = toast.loading('Resetting signature snapshots...');
    try {
      const res = await fetch(`${API_URL}/api/admin/reset-signature-snapshots`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      toast.dismiss(loading);
      if (res.ok) {
        toast.success(data.message);
      } else {
        toast.error(data.message || 'Reset failed');
      }
    } catch (err) {
      toast.dismiss(loading);
      toast.error('Error resetting snapshots');
    }
  };

  const handleDeactivateCertSignature = async (id) => {
    if (!window.confirm('Are you sure you want to deactivate this signature?')) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/signature/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Certificate Signature deactivated');
        fetchActiveCertSignature();
      } else {
        toast.error(data.message || 'Deactivation failed');
      }
    } catch (error) {
      toast.error('Error deactivating signature');
    }
  };

  const handleSignatureUploadSubmit = async (e) => {
    e.preventDefault();
    if (!signatureFile) {
      toast.error('Please select an image file');
      return;
    }
    const cleanFile = await processSignatureImage(signatureFile);
    const formData = new FormData();
    formData.append('file', cleanFile);
    formData.append('signatoryLabel', signatoryLabel);

    const loadingToast = toast.loading('Uploading signature...');
    try {
      const res = await fetch(`${API_URL}/api/diplomas/signature`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
        body: formData
      });
      const data = await res.json();
      toast.dismiss(loadingToast);
      if (res.ok) {
        toast.success('Signature uploaded successfully');
        setActiveSignature(data);
        setSignatureFile(null);
      } else {
        toast.error(data.message || 'Signature upload failed');
      }
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error('Failed to upload signature');
    }
  };

  const handleDeactivateSignature = async (id) => {
    if (!window.confirm('Are you sure you want to deactivate this signature?')) return;
    try {
      const res = await fetch(`${API_URL}/api/diplomas/signature/${id}/deactivate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (res.ok) {
        toast.success('Signature deactivated');
        setActiveSignature(null);
      } else {
        const data = await res.json();
        toast.error(data.message);
      }
    } catch (err) {
      toast.error('Failed to deactivate signature');
    }
  };

  // One batch per programme, mirroring the degree batch list
  const diplomaBatches = Object.values(
    diplomasList.reduce((groups, cert) => {
      const programme = cert.programmeName || 'Uncategorised';
      if (!groups[programme]) groups[programme] = { programme, certs: [] };
      groups[programme].certs.push(cert);
      return groups;
    }, {})
  );
  const previewBatch = diplomaBatches.find(b => b.programme === previewProgramme);
  // Papers always have 6 slots; only show as many as this batch actually uses
  const previewPaperSlots = previewBatch
    ? [0, 1, 2, 3, 4, 5].filter(i =>
        previewBatch.certs.some(c => c.marksData?.papers?.[i]?.code || c.marksData?.papers?.[i]?.name))
    : [];

  // Only count ticked rows still in the open batch (the list can refresh in the background)
  const selectedDiplomas = previewBatch
    ? previewBatch.certs.filter(c => selectedDiplomaIds.includes(c._id))
    : [];

  // Clear the selection whenever a different diploma batch is previewed or the preview closes
  useEffect(() => {
    setSelectedDiplomaIds([]);
  }, [previewProgramme]);

  const toggleDiplomaSelection = (id) => {
    setSelectedDiplomaIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleDeleteSelectedDiplomas = async () => {
    if (selectedDiplomas.length === 0) return;

    const names = selectedDiplomas.slice(0, 5).map(c => `${c.rollNo} - ${c.candidateName}`).join('\n');
    const more = selectedDiplomas.length > 5 ? `\n...and ${selectedDiplomas.length - 5} more` : '';
    if (!window.confirm(`Permanently delete ${selectedDiplomas.length} selected diploma certificate(s)?\n\n${names}${more}\n\nThey will no longer be downloadable or verifiable.`)) return;

    const ids = selectedDiplomas.map(c => c._id);
    const isWholeBatch = ids.length === previewBatch.certs.length;
    setIsDeletingDiplomas(true);
    try {
      const res = await fetch(`${API_URL}/api/diplomas/delete-selected`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`
        },
        body: JSON.stringify({ ids })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message);
        setDiplomasList(prev => prev.filter(c => !ids.includes(c._id)));
        setSelectedDiplomaIds(prev => prev.filter(id => !ids.includes(id)));
        if (isWholeBatch) setPreviewProgramme(null);
      } else {
        toast.error(data.message);
      }
      fetchDiplomas();
    } catch (err) {
      toast.error('Error deleting selected certificates');
    } finally {
      setIsDeletingDiplomas(false);
    }
  };

  const handleExportDiplomaCSV = () => {
    if (!previewBatch) return;
    const headers = [
      'Roll No', 'Certificate No', 'Date of Birth', 'Student Name', "Father's Name",
      'Course', 'Semester', 'Part', 'Academic Year', 'Session', 'Exam Flag', 'Date of Result',
      ...previewPaperSlots.flatMap(i => [
        `P${i + 1} Code`, `P${i + 1} Name`, `P${i + 1} IA`, `P${i + 1} TH`, `P${i + 1} PR/PW`, `P${i + 1} Result`
      ]),
      'Total Max', 'Total Obtained', 'Division'
    ];
    const rows = previewBatch.certs.map(c => {
      const m = c.marksData || {};
      return [
        c.rollNo, c.certificateNo, c.dateOfBirth, c.candidateName, c.fatherName,
        c.courseName, c.semester, m.part, c.academicYear, m.session, m.examFlag, m.dateOfResult,
        ...previewPaperSlots.flatMap(i => {
          const p = m.papers?.[i] || {};
          return [p.code, p.name, p.ia, p.th, p.prpw, p.result];
        }),
        m.overallMax, m.overallObt, c.division
      ];
    });
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');

    // BOM so Excel reads Hindi text as UTF-8
    const url = URL.createObjectURL(new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${previewBatch.programme}_diplomas.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const fetchStudents = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/all-students?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      setStudents(Array.isArray(data) ? data : []);
    } catch (err) { toast.error('Error fetching students'); }
  };

  const fetchApprovedBatches = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/approved-batches?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) {
        toast.error(`Published results: ${data?.message || 'failed to load'} (HTTP ${res.status})`);
        return;
      }
      setApprovedBatches(data);
    } catch (err) { toast.error('Error fetching approved batches'); }
  };

  const handleManagePhotos = async (batch) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/batch-preview/${batch._id}?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      setSelectedPhotoBatch({ ...batch, results: data.results });
    } catch (err) { toast.error('Error loading batch photos'); }
  };

  const handlePhotoUpload = async (studentId, file) => {
    const MAX_SIZE_KB = 50;
    if (file.size > MAX_SIZE_KB * 1024) {
      toast.error(`Photo must be ${MAX_SIZE_KB}KB or smaller. Selected file is ${(file.size / 1024).toFixed(1)}KB.`, {
        duration: 6000,
        style: { borderRadius: 0, background: '#b91c1c', color: '#fff' }
      });
      return;
    }

    const formData = new FormData();
    formData.append('photo', file);
    
    const loadingToast = toast.loading('Uploading photo...');
    
    try {
      const res = await fetch(`${API_URL}/api/admin/upload-photo/${studentId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
        body: formData
      });
      const data = await res.json();
      
      toast.dismiss(loadingToast);
      
      if (res.ok) {
        toast.success(data.message);
        if (previewData) fetchPreview(previewData.batchId);
        if (selectedPhotoBatch) handleManagePhotos(selectedPhotoBatch);
        fetchStudents();
      } else {
        toast.error(`${data.message || 'Upload failed'}${data.error ? ': ' + data.error : ''}`, { duration: 8000 });
      }
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error('Photo upload failed: ' + err.message, { duration: 8000 });
    }
  };

  const fetchTeachers = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/teachers`, {
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data)) {
        setTeachers([]);
        toast.error(data?.message || 'Error fetching teachers');
        return;
      }
      setTeachers(data);
    } catch (err) { toast.error('Error fetching teachers'); }
  };

  const fetchDraftBatches = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/draft-batches?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      setDraftBatches(Array.isArray(data) ? data : []);
    } catch (err) { toast.error('Error fetching drafts'); }
  };

  const fetchPendingBatches = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/pending-results?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      setPendingBatches(Array.isArray(data) ? data : []);
    } catch (err) { toast.error('Error fetching pending batches'); }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file || !subject) return toast.error('Please select file and subject');
    if (!window.confirm(`Are you sure you want to submit this student record batch for "${subject}"? Please verify the file before proceeding.`)) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('subject', subject);
    try {
      const res = await fetch(`${API_URL}/api/admin/upload-students`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` },
        body: formData
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Students uploaded successfully');
        fetchDraftBatches();
        setFile(null);
        setSubject('');
      } else toast.error(data.message);
    } catch (err) { toast.error('Upload failed'); }
  };

  const handleAssign = async () => {
    if (!selectedTeacher || !currentBatch) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/assign-batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`
        },
        body: JSON.stringify({ batchId: currentBatch, teacherId: selectedTeacher })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Batch assigned to teacher');
        setCurrentBatch(null);
        fetchDraftBatches();
      } else toast.error(data.message);
    } catch (err) { toast.error('Error assigning batch'); }
  };

  const handleDeleteDraft = async (batchId) => {
    if (!window.confirm('Are you sure you want to delete this draft batch? This will remove all student data associated with it.')) return;

    try {
      const res = await fetch(`${API_URL}/api/admin/draft-batch/${batchId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Draft batch deleted');
        fetchDraftBatches();
        fetchStudents();
      } else {
        toast.error(data.message);
      }
    } catch (err) {
      toast.error('Error deleting draft batch');
    }
  };

  const handleDeleteApproved = async (batchId) => {
    if (!window.confirm('Are you sure you want to delete this approved batch? This will permanently remove these student results and they will no longer be verifiable.')) return;

    try {
      const res = await fetch(`${API_URL}/api/admin/approved-batch/${batchId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Approved batch deleted');
        fetchApprovedBatches();
        fetchStudents();
      } else {
        toast.error(data.message);
      }
    } catch (err) {
      toast.error('Error deleting approved batch');
    }
  };

  // Clear the selection whenever a different batch is previewed or the preview closes
  useEffect(() => {
    setSelectedResultIds([]);
  }, [previewData?.batchId]);

  const toggleResultSelection = (id) => {
    setSelectedResultIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleDeleteSelected = async () => {
    const selected = previewData.results.filter(r => selectedResultIds.includes(r._id));
    if (selected.length === 0) return;

    const names = selected.slice(0, 5).map(r => `${r.rollNo} - ${r.candidateNameEnglish}`).join('\n');
    const more = selected.length > 5 ? `\n...and ${selected.length - 5} more` : '';
    const publishedWarning = selected.some(r => r.status === 'approved')
      ? '\n\nThese results are published. Their certificates will no longer be verifiable.'
      : '';
    if (!window.confirm(`Permanently delete ${selected.length} selected record(s)?\n\n${names}${more}${publishedWarning}`)) return;

    const { batchId } = previewData;
    const ids = selected.map(r => r._id);
    setIsDeletingSelected(true);
    try {
      const res = await fetch(`${API_URL}/api/admin/batch/${batchId}/delete-selected`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`
        },
        body: JSON.stringify({ resultIds: ids })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message);
        // Drop the rows locally so unsaved mark edits on other students are kept
        setPreviewData(prev => {
          if (!prev || prev.batchId !== batchId) return prev;
          const results = prev.results.filter(r => !ids.includes(r._id));
          return results.length ? { ...prev, results } : null;
        });
        setSelectedResultIds(prev => prev.filter(id => !ids.includes(id)));
        fetchDraftBatches();
        fetchPendingBatches();
        fetchApprovedBatches();
        fetchStudents();
      } else {
        toast.error(data.message);
      }
    } catch (err) {
      toast.error('Error deleting selected records');
    } finally {
      setIsDeletingSelected(false);
    }
  };

  const handleApproval = async (batchId, status) => {
    const endpoint = status === 'approve' ? 'approve-batch' : 'disapprove-batch';
    try {
      const res = await fetch(`${API_URL}/api/admin/${endpoint}/${batchId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || `Batch ${status}d successfully`);
        fetchPendingBatches();
        fetchApprovedBatches();
        fetchStudents();
        setPreviewData(null);
      } else toast.error(data.message);
    } catch (err) { toast.error('Action failed'); }
  };

  const fetchPreview = async (batchId) => {
    try {
      const res = await fetch(`${API_URL}/api/admin/batch-preview/${batchId}?t=${Date.now()}`, {
        headers: { Authorization: `Bearer ${user.token}` },
        cache: 'no-store'
      });
      const data = await res.json();
      setPreviewData({ batchId, results: data.results });
    } catch (err) { toast.error('Preview failed'); }
  };

  const handlePreviewMarkChange = (id, field, value) => {
    setPreviewData(prev => ({
      ...prev,
      results: prev.results.map(r => {
        if (r._id === id) {
          const markValue = value.toString().trim().toUpperCase() === 'AB' ? 'AB' : (parseFloat(value) || 0);
          const updated = { ...r, [field]: markValue };
          const ia = updated.iaMarks === 'AB' ? 0 : (parseFloat(updated.iaMarks) || 0);
          const me = updated.meMarks === 'AB' ? 0 : (parseFloat(updated.meMarks) || 0);
          updated.marksTotal = ia + me;
          
          // Auto-recalculate remarks
          const iaMax = parseFloat(updated.iaMaxMarks) || 0;
          const meMax = parseFloat(updated.meMaxMarks) || 0;
          const FAIL = { english: 'E.R.', hindi: 'अनुत्तीर्ण' };
          
          let newRemark = null;
          const isAB = (v) => v !== null && v !== undefined && v.toString().trim().toUpperCase() === 'AB';
          const iaIsAB = isAB(updated.iaMarks);
          const meIsAB = isAB(updated.meMarks);

          if (iaIsAB && meIsAB) newRemark = { english: 'AB', hindi: 'अनुत्तीर्ण' };
          else if (iaIsAB || meIsAB) newRemark = FAIL;
          else if (updated.iaMarks === null || updated.iaMarks === undefined || updated.iaMarks === '' ||
                   updated.meMarks === null || updated.meMarks === undefined || updated.meMarks === '') {
            newRemark = FAIL;
          } else {
            const iaPercent = iaMax > 0 ? (ia / iaMax) * 100 : 0;
            const mePercent = meMax > 0 ? (me / meMax) * 100 : 0;
            if (iaPercent < 40 || mePercent < 40) {
              newRemark = FAIL;
            } else {
              const totalMax = iaMax + meMax;
              const overallPercent = totalMax > 0 ? ((ia + me) / totalMax) * 100 : 0;
              if (overallPercent >= 75) newRemark = { english: 'Passed, Distinction', hindi: 'उत्तीर्ण, विशिष्टता' };
              else if (overallPercent >= 60) newRemark = { english: 'Passed, First Division', hindi: 'उत्तीर्ण, प्रथम श्रेणी' };
              else if (overallPercent >= 55) newRemark = { english: 'Passed, Second Division', hindi: 'उत्तीर्ण, द्वितीय श्रेणी' };
              else if (overallPercent >= 40) newRemark = { english: 'Passed', hindi: 'उत्तीर्ण' };
              else newRemark = FAIL;
            }
          }
          
          if (newRemark) {
            updated.resultRemarkEnglish = newRemark.english;
            updated.resultRemarkHindi = newRemark.hindi;
          }

          return updated;
        }
        return r;
      })
    }));
  };

  const handlePreviewRemarkChange = (id, field, value) => {
    setPreviewData(prev => ({
      ...prev,
      results: prev.results.map(r => r._id === id ? { ...r, [field]: value } : r)
    }));
  };

  const handleSavePreviewEdits = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/update-batch-results`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}` 
        },
        body: JSON.stringify({
          results: previewData.results.map(r => ({
            resultId: r._id,
            iaMarks: r.iaMarks,
            meMarks: r.meMarks,
            resultRemarkEnglish: r.resultRemarkEnglish,
            resultRemarkHindi: r.resultRemarkHindi
          }))
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Results updated successfully');
        fetchPendingBatches(); // Refresh counts if needed
      } else {
        toast.error(data.message);
      }
    } catch (err) { toast.error('Save failed'); }
  };

  const handleExportCSV = () => {
    if (!previewData || !previewData.results.length) return;
    
    const headers = [
      'S. No.', 'Date of Birth', 'Roll No.', 'Enrolment Number', 
      'Paper Name (Hindi)', 'Paper Name (English)', 
      'Course Year (Hindi)', 'Course Year (English)', 
      "Candidate's Name (Hindi)", "Father's Name (Hindi)", 
      "Candidate's Name (English)", "Father's Name (English)", 
      'Duration (Hindi)', 'Duration (English)', 'Mode (Hindi)', 'Mode (English)', 
      'IA Sub Code', 'ME Sub Code', 'IA Max Mark', 'ME Max Mark', 
      'Maximum Marks', 'Obtained IA Marks', 'Obtained ME Marks', 'Obtained Marks Total', 
      'Result Remark (Hindi)', 'Result Remark (English)', 
      'Date of Result (Hindi)', 'Date of Result (English)', 
      'Subject Code', 'Academic Year', 
      'Course Name (Hindi)', 'Course Name (English)', 
      'Exam Flag', 'Part', 'Semester'
    ];
    
    const rows = previewData.results.map(r => [
      r.sNo || '', r.dateOfBirth || '', r.rollNo || '', r.enrolmentNo || '', 
      r.paperNameHindi || '', r.paperNameEnglish || '', 
      r.courseYearHindi || '', r.courseYearEnglish || '',
      r.candidateNameHindi || '', r.fatherNameHindi || '', 
      r.candidateNameEnglish || '', r.fatherNameEnglish || '', 
      r.durationHindi || '', r.durationEnglish || '', 
      r.modeHindi || '', r.modeEnglish || '', 
      r.iaSubCode || '', r.meSubCode || '', 
      r.iaMaxMarks || 0, r.meMaxMarks || 0,
      r.maxMarks || 0, r.iaMarks || 0, r.meMarks || 0, r.marksTotal || 0,
      r.resultRemarkHindi || '', r.resultRemarkEnglish || '', 
      r.dateOfResultHindi || '', formatDisplayResultDate(r.dateOfResultEnglish) || '', 
      r.subjectCode || '', r.academicYear || '', 
      r.courseNameHindi || '', r.courseNameEnglish || '',
      r.examFlag || '', r.part || '', r.semester || ''
    ]);

    // The results upload expects two header rows: FIELD1..FIELD35, then the column names
    const csvContent = [
      headers.map((_, i) => `FIELD${i + 1}`).join(','),
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    // BOM so Excel reads Hindi text as UTF-8
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${previewData.batchId}_full_data.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleAddTeacher = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_URL}/api/admin/add-teacher`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify(newTeacher)
      });
      if (res.ok) {
        toast.success('Teacher added successfully');
        setNewTeacher({ name: '', email: '', password: '' });
        fetchTeachers();
      } else {
        const data = await res.json();
        toast.error(data.message);
      }
    } catch (err) { toast.error('Failed to add teacher'); }
  };

  const handleRemoveTeacher = async (id) => {
    if (!window.confirm('Are you sure you want to remove this teacher?')) return;
    try {
      const res = await fetch(`${API_URL}/api/admin/teacher/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${user.token}` }
      });
      if (res.ok) {
        toast.success('Teacher removed');
        fetchTeachers();
      } else {
        const data = await res.json();
        toast.error(data.message);
      }
    } catch (err) { toast.error('Failed to remove teacher'); }
  };

  const handleChangePassword = async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/teacher-password/${editingTeacher._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
        body: JSON.stringify({ newPassword })
      });
      if (res.ok) {
        toast.success('Password changed');
        setIsPasswordModalOpen(false);
        setNewPassword('');
      } else {
        const data = await res.json();
        toast.error(data.message);
      }
    } catch (err) { toast.error('Failed to change password'); }
  };

  return (
    <div className="flex flex-col h-screen bg-slate-100 font-sans overflow-hidden">
      {/* Top Navbar */}
      <nav className="bg-[#002147] text-white flex items-center justify-between gap-4 px-4 md:px-6 py-2.5 shrink-0 w-full overflow-x-auto">
        <h1 className="text-base font-semibold whitespace-nowrap shrink-0">Admin Panel</h1>

        <div className="flex items-center gap-4 grow shrink-0">
          {/* Segmented Flow Toggle */}
          <div className="flex bg-black/20 p-1 rounded-lg shrink-0">
            <button
              onClick={() => setActiveFlow('results')}
              aria-pressed={activeFlow === 'results'}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                activeFlow === 'results' ? 'bg-white text-[#002147]' : 'text-[#dbe3ed] hover:text-white'
              }`}
            >
              Degree
            </button>
            <button
              onClick={() => setActiveFlow('diplomas')}
              aria-pressed={activeFlow === 'diplomas'}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                activeFlow === 'diplomas' ? 'bg-white text-[#002147]' : 'text-[#dbe3ed] hover:text-white'
              }`}
            >
              Diplomas
            </button>
          </div>

          <div className="flex items-center justify-evenly gap-1 grow shrink-0">
            {activeFlow === 'results' ? (
              <>
                <NavItem
                  icon={CloudArrowUpIcon}
                  label="Upload Records"
                  active={activeTab === 'upload'}
                  onClick={() => setActiveTab('upload')}
                />
                <NavItem
                  icon={DocumentTextIcon}
                  label="Teacher Assign"
                  active={activeTab === 'drafts'}
                  onClick={() => setActiveTab('drafts')}
                  count={draftBatches.length}
                />
                <NavItem
                  icon={CheckBadgeIcon}
                  label="Approvals"
                  active={activeTab === 'pending'}
                  onClick={() => setActiveTab('pending')}
                  count={pendingBatches.length}
                />
                <NavItem
                  icon={UsersIcon}
                  label="Teachers"
                  active={activeTab === 'teachers'}
                  onClick={() => setActiveTab('teachers')}
                />
                <NavItem
                  icon={CheckBadgeIcon}
                  label="Published"
                  active={activeTab === 'approved'}
                  onClick={() => setActiveTab('approved')}
                  count={approvedBatches.length}
                />
                <NavItem
                  icon={DocumentTextIcon}
                  label="Certificates"
                  active={activeTab === 'certificates'}
                  onClick={() => setActiveTab('certificates')}
                  count={newPhysicalCount}
                />
              </>
            ) : (
              <>
                <NavItem
                  icon={CloudArrowUpIcon}
                  label="Upload CSV"
                  active={activeDiplomaTab === 'upload_diploma'}
                  onClick={() => setActiveDiplomaTab('upload_diploma')}
                />
                <NavItem
                  icon={CheckBadgeIcon}
                  label="Certificates"
                  active={activeDiplomaTab === 'list_diploma'}
                  onClick={() => setActiveDiplomaTab('list_diploma')}
                  count={diplomasList.length}
                />
                <NavItem
                  icon={DocumentTextIcon}
                  label="Signatures"
                  active={activeDiplomaTab === 'signature_settings'}
                  onClick={() => setActiveDiplomaTab('signature_settings')}
                />
                <NavItem
                  icon={BanknotesIcon}
                  label="Fees"
                  active={activeDiplomaTab === 'fees'}
                  onClick={() => setActiveDiplomaTab('fees')}
                />
              </>
            )}
          </div>
        </div>

        <button
          onClick={logout}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-[#dbe3ed] border border-white/25 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <ArrowLeftOnRectangleIcon className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </nav>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        <div className="bg-white border-b border-slate-200 px-6 py-1.5 flex items-center justify-center sm:justify-start shrink-0 [&_h1]:text-[#002147] [&_p]:text-slate-600">
          <Header />
        </div>
        <div className="flex-1 overflow-auto p-4 md:p-6">
          <div className="max-w-7xl mx-auto">
            {activeFlow === 'results' ? (
              <>
                {activeTab === 'certificates' && (
                  <AdminPhysicalCertificates
                    applications={physicalApplications}
                    token={user.token}
                    onChange={fetchPhysicalApplications}
                  />
                )}

                {activeTab === 'upload' && (
              <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200">
                <div className="flex border-b border-slate-200 mb-5">
                  <button
                    className={`py-2 px-4 font-semibold text-sm border-b-2 transition-all ${
                      activeResultUploadTab === 'upload_records' ? 'border-[#002147] text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'
                    }`}
                    onClick={() => setActiveResultUploadTab('upload_records')}
                  >
                    Upload Records
                  </button>
                  <button
                    className={`py-2 px-4 font-semibold text-sm border-b-2 transition-all ${
                      activeResultUploadTab === 'upload_signature' ? 'border-[#002147] text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'
                    }`}
                    onClick={() => setActiveResultUploadTab('upload_signature')}
                  >
                    Upload Signature
                  </button>
                </div>

                {activeResultUploadTab === 'upload_records' && (
                  <div>
                    <div className="flex justify-between items-start mb-5 flex-wrap gap-3">
                      <div>
                        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Upload Records</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Upload degree examination records via Excel (.xlsx) or CSV</p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <a 
                          href="/Degree_Template.xlsx" 
                          download="Degree_Template.xlsx" 
                          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-all border border-slate-300 shadow-sm"
                          title="Download Degree Excel Template"
                        >
                          <DocumentTextIcon className="w-4 h-4 text-emerald-600" />
                          Degree Template (.xlsx)
                        </a>
                        <a 
                          href="/Degree_Template.csv" 
                          download="Degree_Template.csv" 
                          className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-all border border-slate-300 shadow-sm"
                          title="Download Degree CSV Template"
                        >
                          <DocumentTextIcon className="w-4 h-4 text-[#002147]" />
                          Degree Template (.csv)
                        </a>
                      </div>
                    </div>
                    <form onSubmit={handleUpload} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Programme Name</label>
                        <input 
                          type="text" 
                          value={subject} 
                          onChange={(e) => setSubject(e.target.value)} 
                          className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors" 
                          placeholder="e.g. Mathematics" 
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">CSV/Excel File</label>
                        <div className="bg-white border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-slate-500 transition-all cursor-pointer relative">
                          <input 
                            type="file" 
                            onChange={(e) => setFile(e.target.files[0])} 
                            className="absolute inset-0 opacity-0 cursor-pointer" 
                            accept=".csv,.xlsx,.xls" 
                          />
                          <CloudArrowUpIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-xs font-medium text-slate-600">
                            {file ? <span className="text-slate-900 font-semibold">{file.name}</span> : "Click or drag to upload result sheet"}
                          </p>
                        </div>
                      </div>
                      <button type="submit" className="w-full bg-[#002147] text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-[#12427a] active:scale-[0.99] transition-all shadow-sm">
                        Upload Records
                      </button>
                    </form>
                  </div>
                )}

                {activeResultUploadTab === 'upload_signature' && (
                  <div className="w-full">
                    <h2 className="text-xl font-semibold tracking-tight text-slate-900 mb-1">Certificate Signature</h2>
                    <p className="text-xs text-slate-500 mb-5">Manage the signature rendered on regular certificates (O.S.D. (Examination) & Controller of Examination).</p>

                    {/* Active Signatures List */}
                    <div className="mb-6 p-5 bg-white border border-slate-200 rounded-xl shadow-sm">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-xs font-semibold text-slate-700">Active Signatures</h3>
                      </div>
                      {activeCertSignatures.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {activeCertSignatures.map(sig => (
                            <div key={sig._id} className="flex flex-col gap-3 bg-slate-50 border border-slate-200 p-3 rounded-lg">
                              <div className="h-24 w-full flex items-center justify-center bg-white border border-slate-200 rounded p-2 shadow-sm">
                                <img 
                                  src={sig.imageData || `${API_URL}/${sig.filePath}`} 
                                  alt="" 
                                  className="max-h-full max-w-full object-contain mix-blend-multiply" 
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-2">
                                <span className="bg-slate-50 text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0">
                                  {sig.signatoryLabel || sig.role}
                                </span>
                                <div className="flex items-center gap-2">
                                  <p className="text-[10px] text-slate-400 font-medium">Uploaded: {new Date(sig.uploadedAt).toLocaleDateString()}</p>
                                  <button 
                                    type="button" 
                                    onClick={() => handleDeactivateCertSignature(sig._id)}
                                    className="bg-red-50 text-red-600 border border-red-100 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-red-100 hover:text-red-700 transition-all active:scale-[0.98] shrink-0"
                                  >
                                    Deactivate
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-5 text-slate-400 text-xs font-medium bg-slate-50 rounded-lg border border-dashed border-slate-200">
                          No active signatures uploaded. Certs will display empty space.
                        </div>
                      )}
                    </div>


                    <form onSubmit={handleCertSignatureUploadSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Select Signature Role</label>
                        <div className="flex gap-3">
                          <label className={`flex-1 border p-3 rounded-lg cursor-pointer transition-all ${certSignatureRole === 'O.S.D. (Examination)' ? 'border-[#002147] bg-slate-50 ring-1 ring-[#002147]' : 'border-slate-300 hover:border-slate-400 bg-white'}`}>
                            <input 
                              type="radio" 
                              name="signatureRole" 
                              value="O.S.D. (Examination)" 
                              checked={certSignatureRole === 'O.S.D. (Examination)'} 
                              onChange={(e) => setCertSignatureRole(e.target.value)} 
                              className="sr-only"
                            />
                            <input 
                              type="text"
                              value={authLabelInput}
                              onChange={(e) => setAuthLabelInput(e.target.value)}
                              onClick={(e) => setCertSignatureRole('O.S.D. (Examination)')}
                              placeholder="O.S.D. (Examination)"
                              className="font-semibold text-sm text-slate-900 bg-transparent outline-none w-full border-b border-transparent focus:border-slate-400 transition-colors placeholder:text-slate-400"
                            />
                          </label>
                          <label className={`flex-1 border p-3 rounded-lg cursor-pointer transition-all ${certSignatureRole === 'Controller of Examination' ? 'border-[#002147] bg-slate-50 ring-1 ring-[#002147]' : 'border-slate-300 hover:border-slate-400 bg-white'}`}>
                            <input 
                              type="radio" 
                              name="signatureRole" 
                              value="Controller of Examination" 
                              checked={certSignatureRole === 'Controller of Examination'} 
                              onChange={(e) => setCertSignatureRole(e.target.value)} 
                              className="sr-only"
                            />
                            <input 
                              type="text"
                              value={controllerLabelInput}
                              onChange={(e) => setControllerLabelInput(e.target.value)}
                              onClick={(e) => setCertSignatureRole('Controller of Examination')}
                              placeholder="Controller of Examination"
                              className="font-semibold text-sm text-slate-900 bg-transparent outline-none w-full border-b border-transparent focus:border-slate-400 transition-colors placeholder:text-slate-400"
                            />
                          </label>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload Signature</label>
                        <div className="bg-white border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-slate-500 transition-all cursor-pointer relative">
                          <input 
                            type="file" 
                            onChange={async (e) => {
                              const file = e.target.files[0];
                              if (file) {
                                const cleanFile = await processSignatureImage(file);
                                setCertSignatureFile(cleanFile);
                              }
                            }} 
                            className="absolute inset-0 opacity-0 cursor-pointer" 
                            accept="image/*" 
                          />
                          {certSignatureFile ? (
                            <>
                              <img
                                src={URL.createObjectURL(certSignatureFile)}
                                alt="Signature preview"
                                className="max-h-20 mx-auto mb-2 object-contain mix-blend-multiply"
                              />
                              <p className="text-xs text-slate-900 font-semibold">{certSignatureFile.name}</p>
                              <span className="inline-block mt-1 text-[10px] text-green-700 bg-green-50 px-2 py-0.5 rounded font-medium">
                                Transparent PNG ready
                              </span>
                            </>
                          ) : (
                            <>
                              <CloudArrowUpIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                              <p className="text-xs font-medium text-slate-600">Click or drag to upload signature</p>
                              <p className="text-[10px] text-slate-500 mt-1">Background is automatically removed and converted to transparent PNG</p>
                            </>
                          )}
                        </div>
                      </div>

                      <button type="submit" className="w-full bg-[#002147] text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-[#12427a] active:scale-[0.99] transition-all shadow-sm">
                        Activate New Signature
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'drafts' && (
              <div className="space-y-4">
                {!selectedPhotoBatch ? (
                  <>
                    <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                      <h2 className="text-xl font-semibold text-slate-800">Teacher Assignment</h2>
                      <span className="bg-[#dbe3ed] text-[#002147] px-4 py-1.5 rounded-full text-sm font-semibold">
                        {draftBatches.length} Available
                      </span>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Batch Details</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Subject</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Students</th>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Date</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Status</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {draftBatches.map((batch, index) => (
                            <tr key={batch._id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-5 py-3 text-sm">
                                <p className="font-semibold text-slate-800 font-mono text-sm">
                                  #{String(batch.batchSeq || (index + 1)).padStart(2, '0')}
                                </p>
                              </td>
                              <td className="px-5 py-3 text-sm text-slate-600">{batch.subject}</td>
                              <td className="px-5 py-3 text-sm text-slate-600">{batch.studentCount}</td>
                              <td className="px-5 py-3 text-sm text-slate-500">{new Date(batch.createdAt).toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-sm">
                                <span className="bg-slate-100 text-slate-600 px-3 py-1 rounded-full text-xs font-semibold">DRAFT</span>
                              </td>
                              <td className="px-5 py-3 text-sm">
                                <div className="flex items-center gap-4">
                                  {batch.uploader?.role === 'teacher' ? (
                                    <button 
                                      onClick={() => setCurrentBatch(batch._id)} 
                                      className="text-green-600 font-semibold hover:text-green-800 flex items-center gap-1 group"
                                      title="Reassign Teacher"
                                    >
                                      {batch.uploader.name}
                                    </button>
                                  ) : (
                                    <button 
                                      onClick={() => setCurrentBatch(batch._id)} 
                                      className="text-[#002147] font-semibold hover:text-[#12427a] flex items-center gap-1 group"
                                    >
                                      Assign Teacher
                                      <span className="transform group-hover:translate-x-1 transition-transform">→</span>
                                    </button>
                                  )}
                                  <button 
                                    onClick={() => handleManagePhotos(batch)}
                                    className="text-orange-500 hover:text-orange-700 p-1.5 hover:bg-orange-50 rounded-lg transition-all"
                                    title="Manage Photographs"
                                  >
                                    <PhotoIcon className="w-5 h-5" />
                                  </button>
                                  <button 
                                    onClick={() => fetchPreview(batch._id)}
                                    className="text-slate-500 hover:text-[#12427a] p-1.5 hover:bg-[#f0f4f8] rounded-lg transition-all"
                                    title="Preview Draft"
                                  >
                                    <EyeIcon className="w-5 h-5" />
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteDraft(batch._id)}
                                    className="text-red-500 hover:text-red-700 p-1.5 hover:bg-red-50 rounded-lg transition-all"
                                    title="Delete Draft"
                                  >
                                    <TrashIcon className="w-5 h-5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {draftBatches.length === 0 && (
                            <tr>
                              <td colSpan="5" className="p-12 text-center">
                                <DocumentTextIcon className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                                <p className="text-slate-400">No Marks Submission to assign</p>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="space-y-6 animate-in slide-in-from-right duration-300">
                    <div className="flex items-center justify-between">
                      <button 
                        onClick={() => setSelectedPhotoBatch(null)}
                        className="flex items-center gap-2 text-slate-500 hover:text-[#12427a] font-semibold transition-colors"
                      >
                        <ArrowLeftOnRectangleIcon className="w-5 h-5 rotate-180" />
                        Back to Drafts
                      </button>
                      <h2 className="text-xl font-semibold text-slate-800 tracking-tight">{selectedPhotoBatch.subject}</h2>
                      <div className="bg-[#f0f4f8] text-[#002147] px-4 py-1.5 rounded-full text-xs font-semibold border border-[#dbe3ed]">
                        {selectedPhotoBatch.results.length} Students
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Student Name</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Roll Number</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Upload Photograph</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedPhotoBatch.results.map(r => (
                            <tr key={r._id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="px-5 py-3 text-sm">
                                <div className="flex items-center gap-4">
                                  {r.student?.profileImageId ? (
                                    <img 
                                      src={
                                        r.student.profileImageId.startsWith('http') || r.student.profileImageId.startsWith('data:')
                                          ? r.student.profileImageId
                                          : `${API_URL}/uploads/${r.student.profileImageId}`
                                      }
                                      className="w-10 h-10 rounded-full object-cover ring-2 ring-[#dbe3ed] shadow-sm" 
                                      alt="" 
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 border-2 border-dashed border-slate-200">
                                      <PhotoIcon className="w-5 h-5" />
                                    </div>
                                  )}
                                  <div>
                                    <p className="font-semibold text-slate-800">{r.candidateNameEnglish}</p>
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">{r.enrolmentNo}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3 text-sm text-center font-mono font-semibold text-[#002147] bg-[#f0f4f8]/30">
                                {r.rollNo}
                              </td>
                              <td className="px-5 py-3 text-sm text-right">
                                {r.status === 'approved' && r.student?.profileImageId ? (
                                  <span className="inline-flex items-center gap-1 text-slate-500 font-semibold text-sm bg-slate-100 px-4 py-2 rounded-xl cursor-not-allowed">
                                    <LockClosedIcon className="w-4 h-4" />
                                    Locked (Published)
                                  </span>
                                ) : (
                                  <label className={`cursor-pointer inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold active:scale-95 transition-all shadow-sm ${r.student?.profileImageId ? 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-sm' : 'bg-[#002147] text-white hover:bg-[#12427a]'}`}>
                                    <CloudArrowUpIcon className="w-4 h-4" />
                                    {r.student?.profileImageId ? 'Change Photo' : 'Upload Photo'}
                                    <input 
                                      type="file" 
                                      className="hidden" 
                                      accept="image/*"
                                      onChange={(e) => {
                                        if (e.target.files?.[0]) {
                                          handlePhotoUpload(r.student?._id || r.student, e.target.files[0]);
                                        }
                                      }}
                                    />
                                  </label>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'pending' && (
              <div className="space-y-4">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                  <h2 className="text-xl font-semibold text-slate-800">Result Approval</h2>
                  <span className="bg-yellow-100 text-yellow-700 px-4 py-1.5 rounded-full text-sm font-semibold">
                    {pendingBatches.length} Awaiting Review
                  </span>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                   <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Batch Info</th>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Assigned Teacher</th>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Students</th>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Date</th>
                        <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pendingBatches.map(batch => (
                        <tr key={batch._id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-5 py-3 text-sm">
                            <p className="font-semibold text-slate-800">{batch.batchName}</p>
                            <p className="text-xs text-slate-400">{batch.subject}</p>
                          </td>
                          <td className="px-5 py-3 text-sm">
                            <div className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-[#f0f4f8] text-[#002147] flex items-center justify-center font-semibold text-xs">
                                {(batch.teacher?.name || 'T').charAt(0).toUpperCase()}
                              </div>
                              <span className="text-slate-700">{batch.teacher?.name || '—'}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3 text-sm text-center text-slate-600">{batch.studentCount}</td>
                          <td className="px-5 py-3 text-sm text-slate-500">
                            {batch.submittedAt ? new Date(batch.submittedAt).toLocaleDateString() : '—'}
                          </td>
                          <td className="px-5 py-3 text-sm">
                            <div className="flex justify-end gap-2">
                              <button onClick={() => fetchPreview(batch._id)} className="px-4 py-2 text-sm font-semibold bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors">Preview</button>
                              <button onClick={() => handleApproval(batch._id, 'approve')} className="px-4 py-2 text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 rounded-lg transition-colors">Approve</button>
                              <button onClick={() => handleApproval(batch._id, 'disapprove')} className="px-4 py-2 text-sm font-semibold bg-white text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors">Reject</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {pendingBatches.length === 0 && (
                        <tr>
                          <td colSpan="5" className="p-12 text-center text-slate-400">No batches Result Approval</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'approved' && (
              <div className="space-y-4">
                {!selectedPhotoBatch ? (
                  <>
                    <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                      <h2 className="text-xl font-semibold text-slate-800">Published Results</h2>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setPublishedFilter(publishedFilter === 'approved' ? 'all' : 'approved')}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${publishedFilter === 'approved' ? 'bg-green-600 text-white ring-2 ring-green-400' : 'bg-green-100 text-green-700 hover:bg-green-200'}`}
                        >
                          {approvedBatches.filter(b => b.status === 'approved').length} Approved
                        </button>
                        <button
                          onClick={() => setPublishedFilter(publishedFilter === 'disapproved' ? 'all' : 'disapproved')}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${publishedFilter === 'disapproved' ? 'bg-red-600 text-white ring-2 ring-red-400' : 'bg-red-100 text-red-700 hover:bg-red-200'}`}
                        >
                          {approvedBatches.filter(b => b.status === 'disapproved').length} Disapproved
                        </button>
                      </div>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                       <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Batch Info</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Assigned Teacher</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Students</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Date</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Status</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {approvedBatches
                            .filter(b => publishedFilter === 'all' || b.status === publishedFilter)
                            .map(batch => (
                            <tr
                              key={batch._id}
                              className={`transition-colors ${
                                batch.status === 'disapproved'
                                  ? 'bg-red-50/60 hover:bg-red-50'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <td className="px-5 py-3 text-sm">
                                <p className="font-semibold text-slate-800">{batch.batchName?.split(' - ')[0] ?? batch.batchName}</p>
                                <p className="text-xs text-slate-400">{batch.subject}</p>
                              </td>
                              <td className="px-5 py-3 text-sm">
                                <div className="flex items-center gap-2">
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-semibold text-xs ${batch.status === 'disapproved' ? 'bg-red-100 text-red-600' : 'bg-[#f0f4f8] text-[#002147]'}`}>
                                    {(batch.teacher?.name || 'T').charAt(0).toUpperCase()}
                                  </div>
                                  <span className="text-slate-700">{batch.teacher?.name || '—'}</span>
                                </div>
                              </td>
                              <td className="px-5 py-3 text-sm text-center text-slate-600">{batch.studentCount}</td>
                              <td className="px-5 py-3 text-sm text-slate-500">
                                {(() => {
                                  const d = batch.status === 'disapproved'
                                    ? batch.disapprovedAt || batch.approvedAt || batch.submittedAt || batch.createdAt
                                    : batch.approvedAt || batch.submittedAt || batch.createdAt;
                                  return d ? new Date(d).toLocaleDateString() : '—';
                                })()}
                              </td>
                              <td className="px-5 py-3 text-sm text-center">
                                {batch.status === 'disapproved' ? (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-semibold border bg-red-50 text-red-700 border-red-200 rounded-full">
                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />
                                    Disapproved
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-[10px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200 rounded-full">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
                                    Approved
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3 text-sm">
                                <div className="flex justify-end gap-2 items-center">
                                  <button
                                    onClick={() => fetchPreview(batch._id)}
                                    className="text-[#002147] hover:text-[#12427a] p-1.5 hover:bg-[#f0f4f8] rounded-lg transition-all"
                                    title="Preview Results"
                                  >
                                    <EyeIcon className="w-5 h-5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteApproved(batch._id)}
                                    className="text-red-500 hover:text-red-700 p-1.5 hover:bg-red-50 rounded-lg transition-all"
                                    title="Delete Batch"
                                  >
                                    <TrashIcon className="w-5 h-5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {approvedBatches.filter(b => publishedFilter === 'all' || b.status === publishedFilter).length === 0 && (
                            <tr>
                              <td colSpan="6" className="p-12 text-center text-slate-400">No Published Results found</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="space-y-6 animate-in slide-in-from-right duration-300">
                    <div className="flex items-center justify-between">
                      <button 
                        onClick={() => setSelectedPhotoBatch(null)}
                        className="flex items-center gap-2 text-slate-500 hover:text-[#12427a] font-semibold transition-colors"
                      >
                        <ArrowLeftOnRectangleIcon className="w-5 h-5 rotate-180" />
                        Back to Approved
                      </button>
                      <h2 className="text-xl font-semibold text-slate-800 tracking-tight">{selectedPhotoBatch.subject}</h2>
                      <div className="bg-[#f0f4f8] text-[#002147] px-4 py-1.5 rounded-full text-xs font-semibold border border-[#dbe3ed]">
                        {selectedPhotoBatch.results.length} Students
                      </div>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Student Name</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Roll Number</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Upload Photograph</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedPhotoBatch.results.map(r => (
                            <tr key={r._id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="px-5 py-3 text-sm">
                                <div className="flex items-center gap-4">
                                  {r.student?.profileImageId ? (
                                    <img 
                                      src={
                                        r.student.profileImageId.startsWith('http') || r.student.profileImageId.startsWith('data:')
                                          ? r.student.profileImageId
                                          : `${API_URL}/uploads/${r.student.profileImageId}`
                                      }
                                      className="w-10 h-10 rounded-full object-cover ring-2 ring-[#dbe3ed] shadow-sm" 
                                      alt="" 
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 border-2 border-dashed border-slate-200">
                                      <PhotoIcon className="w-5 h-5" />
                                    </div>
                                  )}
                                  <div>
                                    <p className="font-semibold text-slate-800">{r.candidateNameEnglish}</p>
                                    <p className="text-[10px] text-slate-400 uppercase font-semibold">{r.enrolmentNo}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-5 py-3 text-sm text-center font-mono font-semibold text-[#002147] bg-[#f0f4f8]/30">
                                {r.rollNo}
                              </td>
                              <td className="px-5 py-3 text-sm text-right">
                                <span className="inline-flex items-center gap-1 text-slate-500 font-semibold text-sm bg-slate-100 px-4 py-2 rounded-lg cursor-not-allowed">
                                  <LockClosedIcon className="w-4 h-4" />
                                  Locked (Published)
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}


            {activeTab === 'teachers' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                <div className="lg:col-span-2 lg:order-1">
                  <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 border-b">
                        <tr>
                          <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Teacher</th>
                          <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Contact</th>
                          <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {teachers.map(teacher => (
                          <tr key={teacher._id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 text-sm">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-[#f0f4f8] text-[#002147] flex items-center justify-center font-semibold">
                                  {(teacher.name || teacher.email || 'T').charAt(0).toUpperCase()}
                                </div>
                                <span className="font-semibold text-slate-800">{teacher.name || '—'}</span>
                              </div>
                            </td>
                            <td className="px-5 py-3 text-sm text-slate-500 text-sm">{teacher.email}</td>
                            <td className="px-5 py-3 text-sm text-right">
                              <div className="flex justify-end gap-3">
                                <button onClick={() => { setEditingTeacher(teacher); setIsPasswordModalOpen(true); }} className="text-[#002147] font-semibold text-sm hover:underline">Reset</button>
                                <button onClick={() => handleRemoveTeacher(teacher._id)} className="text-red-600 font-semibold text-sm hover:underline">Delete</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-1 lg:order-2">
                  <div className="bg-white rounded-xl shadow-sm border sticky top-8 overflow-hidden">
                    <button
                      onClick={() => setIsRegisterOpen(!isRegisterOpen)}
                      className="w-full flex items-center justify-between p-6 text-left"
                    >
                      <h2 className="text-xl font-semibold text-slate-800">Register Teacher</h2>
                      <span className={`transform transition-transform duration-200 text-slate-400 ${isRegisterOpen ? 'rotate-180' : ''}`}>▼</span>
                    </button>
                    {isRegisterOpen && (
                      <form onSubmit={handleAddTeacher} className="space-y-4 px-6 pb-6">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                          <input type="text" placeholder="John Doe" value={newTeacher.name} onChange={(e) => setNewTeacher({...newTeacher, name: e.target.value})} className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors" required />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                          <input type="email" placeholder="john@example.com" value={newTeacher.email} onChange={(e) => setNewTeacher({...newTeacher, email: e.target.value})} className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors" required />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                          <input type="password" placeholder="••••••••" value={newTeacher.password} onChange={(e) => setNewTeacher({...newTeacher, password: e.target.value})} className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors" required />
                        </div>
                        <button type="submit" className="w-full bg-[#002147] text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-[#12427a] transition-all shadow-sm">Create Account</button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}
              </>
            ) : (
              <>
                 {activeDiplomaTab === 'upload_diploma' && (
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200">
                    <div className="flex justify-between items-start mb-5">
                      <div>
                        <h2 className="text-xl font-semibold tracking-tight text-slate-900">Upload Diploma Records</h2>
                        <p className="text-xs text-slate-500 mt-0.5">Upload diploma examination records via CSV</p>
                      </div>
                    </div>
                    <form onSubmit={handleDiplomaUploadSubmit} className="space-y-4">
                      {/* Programme Name Field */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Programme Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={diplomaProgrammeName}
                          onChange={(e) => setDiplomaProgrammeName(e.target.value)}
                          placeholder="e.g. Bachelor of Computer Applications (BCA)"
                          className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors"
                          required
                        />
                        <p className="text-[11px] text-slate-500 mt-1">This name will be used to group students in the Certificates list.</p>
                      </div>

                      {/* CSV File Upload */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">CSV File <span className="text-red-500">*</span></label>
                        <div className="bg-white border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-slate-500 transition-all cursor-pointer relative">
                          <input
                            type="file"
                            onChange={(e) => setDiplomaFile(e.target.files[0])}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                            accept=".csv"
                          />
                          <CloudArrowUpIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="text-xs font-medium text-slate-600">
                            {diplomaFile ? <span className="text-slate-900 font-semibold">{diplomaFile.name}</span> : "Click or drag to upload Diploma CSV"}
                          </p>
                        </div>
                      </div>
                      <button type="submit" className="w-full bg-[#002147] text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-[#12427a] active:scale-[0.99] transition-all shadow-sm">
                        Upload Diploma Records
                      </button>

                      {/* Sample CSV Download */}
                      <button
                        type="button"
                        onClick={() => {
                          const headers = [
                            'S.No','DateOfBirth','ExamRollNo','CandidateName','FatherName',
                            'P1_Code','P1_Name','P1_IA','P1_TH','P1_PRPW','P1_Result',
                            'P2_Code','P2_Name','P2_IA','P2_TH','P2_PRPW','P2_Result',
                            'P3_Code','P3_Name','P3_IA','P3_TH','P3_PRPW','P3_Result',
                            'P4_Code','P4_Name','P4_IA','P4_TH','P4_PRPW','P4_Result',
                            'P5_Code','P5_Name','P5_IA','P5_TH','P5_PRPW','P5_Result',
                            'P6_Code','P6_Name','P6_IA','P6_TH','P6_PRPW','P6_Result',
                            'TotalMaxMarks','TotalObtainedMarks','Division',
                            'CourseName','Date','Session','Semester','Part','ExamFlag','AcademicYear'
                          ];
                          const sample = [
                            '1','10/08/2001','BCA2301','RAHUL SHARMA','SUNIL SHARMA',
                            'BCA101','Programming Fundamentals','18/20','55/80','','Pass',
                            'BCA102','Mathematics','16/20','48/80','','Pass',
                            'BCA103','English','17/20','50/80','','Pass',
                            '','','','','','','',
                            '','','','','','','',
                            '','','','','','','',
                            '300','204','First Division',
                            'Bachelor of Computer Applications','15/06/2024','Annual','3rd','I','Regular','2023-24'
                          ];
                          const csv = [headers.join(','), sample.join(',')].join('\n');
                          const blob = new Blob([csv], { type: 'text/csv' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = 'diploma_sample_template.csv';
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="w-full bg-white border border-slate-300 text-slate-700 py-2.5 rounded-lg font-semibold hover:bg-slate-100 transition-all flex items-center justify-center gap-2 text-sm shadow-sm"
                      >
                        <DocumentTextIcon className="w-4 h-4 text-[#002147]" />
                        Download Sample CSV Template
                      </button>
                    </form>

                    {diplomaUploadResult && (
                      <div className="mt-6 p-5 bg-white border border-slate-200 rounded-xl shadow-sm">
                        <h3 className="text-xs font-semibold text-slate-700 mb-3">Upload Report</h3>
                        <div className="flex gap-3 mb-3">
                          <span className="bg-green-100 text-green-800 px-3 py-1 rounded text-xs font-semibold">Processed: {diplomaUploadResult.processedCount}</span>
                          <span className="bg-red-100 text-red-800 px-3 py-1 rounded text-xs font-semibold">Failed: {diplomaUploadResult.failedCount}</span>
                        </div>
                        {diplomaUploadResult.errors && diplomaUploadResult.errors.length > 0 && (
                          <div className="max-h-60 overflow-y-auto border border-red-200 bg-red-50 rounded-xl p-4 space-y-2">
                            {diplomaUploadResult.errors.map((err, idx) => (
                              <p key={idx} className="text-xs text-red-700 font-medium">
                                <b>Row {err.row} (Roll No: {err.rollNo}):</b> {err.error}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeDiplomaTab === 'list_diploma' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
                      <div>
                        <h2 className="text-xl font-semibold text-slate-800">Diploma Certificates</h2>
                        <p className="text-slate-500">Grouped by Programme. Preview a batch to view all its students.</p>
                      </div>
                      <button
                        onClick={async () => {
                          const toastId = toast.loading('Generating bulk ZIP...');
                          try {
                            const res = await fetch(`${API_URL}/api/diplomas/bulk-download`, {
                              headers: { Authorization: `Bearer ${user.token}` }
                            });
                            if (!res.ok) {
                              const err = await res.json();
                              toast.error(err.message || 'Bulk download failed', { id: toastId });
                              return;
                            }
                            const blob = await res.blob();
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = 'diploma_certificates.zip';
                            a.click();
                            URL.revokeObjectURL(url);
                            toast.success('ZIP downloaded!', { id: toastId });
                          } catch (err) {
                            toast.error('Bulk download failed', { id: toastId });
                          }
                        }}
                        className="bg-[#002147] text-white px-4 py-2.5 rounded-lg font-semibold hover:bg-[#12427a] active:scale-[0.99] transition-all shadow-sm flex items-center gap-2 text-sm"
                      >
                        <CloudArrowUpIcon className="w-5 h-5" />
                        Download Bulk ZIP
                      </button>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                      <table className="w-full text-left">
                        <thead className="bg-slate-50 border-b">
                          <tr>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Programme</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-center">Students</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap">Last Upload</th>
                            <th className="px-5 py-3 text-xs font-semibold text-slate-500 whitespace-nowrap text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {diplomaBatches.map(({ programme, certs }) => (
                            <tr key={programme} className="hover:bg-slate-50 transition-colors">
                              <td className="px-5 py-3 text-sm">
                                <p className="font-semibold text-slate-800">{programme}</p>
                                <p className="text-xs text-slate-400">{[...new Set(certs.map(c => c.courseName))].join(', ')}</p>
                              </td>
                              <td className="px-5 py-3 text-sm text-center text-slate-600">{certs.length}</td>
                              {/* The list API returns newest first */}
                              <td className="px-5 py-3 text-sm text-slate-500">{new Date(certs[0].createdAt).toLocaleDateString()}</td>
                              <td className="px-5 py-3 text-sm">
                                <div className="flex justify-end">
                                  <button
                                    onClick={() => setPreviewProgramme(programme)}
                                    className="text-[#002147] hover:text-[#12427a] p-1.5 hover:bg-[#f0f4f8] rounded-lg transition-all"
                                    title="Preview Batch"
                                  >
                                    <EyeIcon className="w-5 h-5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {diplomaBatches.length === 0 && (
                            <tr>
                              <td colSpan="4" className="p-12 text-center text-slate-400">No Diploma Certificates generated yet.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}


                {activeDiplomaTab === 'fees' && <AdminCertificateFees token={user.token} />}

                {activeDiplomaTab === 'signature_settings' && (
                  <div className="bg-white p-5 md:p-6 rounded-xl border border-slate-200">
                    <h2 className="text-xl font-semibold tracking-tight text-slate-900 mb-1">Diploma Signature</h2>
                    <p className="text-xs text-slate-500 mb-5">Manage the signature rendered on all diploma certificates.</p>

                    {/* Current Signature Display */}
                    <div className="mb-6 p-5 bg-white border border-slate-200 rounded-xl shadow-sm">
                      <h3 className="text-xs font-semibold text-slate-700 mb-3">Active Signature</h3>
                      {activeSignature ? (
                        <div className="flex flex-col gap-3 bg-slate-50 border border-slate-200 p-3 rounded-lg md:max-w-lg">
                          <div className="h-24 w-full flex items-center justify-center bg-white border border-slate-200 rounded p-2 shadow-sm">
                            <img
                              src={`${API_URL}/api/${activeSignature.filePath}`}
                              alt="Active Signature"
                              className="max-h-full max-w-full object-contain mix-blend-multiply"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-slate-600 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold">{activeSignature.signatoryLabel}</span>
                            <div className="flex items-center gap-2">
                              <p className="text-[10px] text-slate-400 font-medium">Uploaded: {new Date(activeSignature.uploadedAt).toLocaleDateString()}</p>
                              <button
                                type="button"
                                onClick={() => handleDeactivateSignature(activeSignature._id)}
                                className="bg-red-50 text-red-600 border border-red-100 px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-red-100 hover:text-red-700 transition-all active:scale-[0.98] shrink-0"
                              >
                                Deactivate
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-center py-5 text-slate-400 text-xs font-medium bg-slate-50 rounded-lg border border-dashed border-slate-200">
                          No active signature uploaded. Certs will display empty space.
                        </div>
                      )}
                    </div>

                    {/* Signature Upload Form */}
                    <form onSubmit={handleSignatureUploadSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Upload Signature</label>
                        <div className="bg-white border-2 border-dashed border-slate-300 rounded-lg p-6 text-center hover:border-slate-500 transition-all cursor-pointer relative">
                          <input 
                            type="file" 
                            onChange={async (e) => {
                              const file = e.target.files[0];
                              if (file) {
                                const cleanFile = await processSignatureImage(file);
                                setSignatureFile(cleanFile);
                              }
                            }} 
                            className="absolute inset-0 opacity-0 cursor-pointer" 
                            accept="image/*" 
                          />
                          {signatureFile ? (
                            <>
                              <img
                                src={URL.createObjectURL(signatureFile)}
                                alt="Signature preview"
                                className="max-h-20 mx-auto mb-2 object-contain mix-blend-multiply"
                              />
                              <p className="text-xs text-slate-900 font-semibold">{signatureFile.name}</p>
                              <span className="inline-block mt-1 text-[10px] text-green-700 bg-green-50 px-2 py-0.5 rounded font-medium">
                                Transparent PNG ready
                              </span>
                            </>
                          ) : (
                            <>
                              <CloudArrowUpIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                              <p className="text-xs font-medium text-slate-600">Click or drag to upload signature</p>
                              <p className="text-[10px] text-slate-500 mt-1">Background is automatically removed and converted to transparent PNG</p>
                            </>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Signatory Designation / Label</label>
                        <input 
                          type="text" 
                          value={signatoryLabel}
                          onChange={(e) => setSignatoryLabel(e.target.value)}
                          placeholder="e.g. O.S.D. (Examination)"
                          className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors"
                        />
                      </div>

                      <button type="submit" className="w-full bg-[#002147] text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-[#12427a] active:scale-[0.99] transition-all shadow-sm">
                        {activeSignature ? "Replace Active Signature" : "Upload Active Signature"}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      {/* Modals */}
      {currentBatch && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white p-6 rounded-xl w-full max-w-md shadow-2xl animate-in fade-in zoom-in duration-200">
            <h3 className="text-xl font-semibold mb-2 text-slate-800">Assign Teacher</h3>
            <p className="text-slate-500 mb-6">Select a teacher to process this batch of results.</p>
            <select 
              value={selectedTeacher} 
              onChange={(e) => setSelectedTeacher(e.target.value)} 
              className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors mb-6"
            >
              <option value="">Choose a teacher...</option>
              {teachers.map(t => <option key={t._id} value={t._id}>{t.name} ({t.email})</option>)}
            </select>
            <div className="flex gap-3">
              <button onClick={handleAssign} className="flex-1 bg-[#002147] text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-[#12427a] shadow-sm">Confirm Assignment</button>
              <button onClick={() => setCurrentBatch(null)} className="flex-1 bg-slate-100 text-slate-600 py-2.5 rounded-lg text-sm font-semibold hover:bg-slate-200">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {previewData && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-xl w-full max-w-[95vw] max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="text-xl font-semibold text-slate-800">Batch Preview & Edit</h3>
                <p className="text-slate-500 text-sm">{previewData.batchId}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={handleDeleteSelected}
                  disabled={selectedResultIds.length === 0 || isDeletingSelected}
                  title={selectedResultIds.length === 0 ? 'Tick the students you want to delete' : 'Delete selected records'}
                  className="bg-white text-red-700 border border-red-200 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-red-50 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <TrashIcon className="w-5 h-5" />
                  {isDeletingSelected ? 'Deleting...' : `Delete Selected (${selectedResultIds.length})`}
                </button>
                <button
                  onClick={handleExportCSV}
                  className="bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-slate-200 transition-all flex items-center gap-2"
                >
                  <CloudArrowUpIcon className="w-5 h-5" />
                  Export CSV
                </button>
                {activeTab !== 'approved' && activeTab !== 'pending' && (
                  <button 
                    onClick={handleSavePreviewEdits} 
                    className="bg-[#002147] text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-[#12427a] shadow-sm transition-all"
                  >
                    Save Changes
                  </button>
                )}
                <button 
                  onClick={() => setPreviewData(null)} 
                  className="p-2 rounded-full hover:bg-slate-100 transition-colors"
                >
                  <XMarkIcon className="w-6 h-6 text-slate-400" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6">
              <div className="inline-block min-w-full align-middle border rounded-xl overflow-hidden shadow-sm">
                <table className="min-w-full text-xs text-left border-separate border-spacing-0">
                  <thead className="bg-slate-50 sticky top-0 z-20 shadow-sm">
                    <tr>
                      <th className="px-3 py-2 border-b border-r bg-slate-50 sticky left-0 z-30 font-semibold text-slate-500 whitespace-nowrap">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label="Select all students"
                            className="w-4 h-4 cursor-pointer accent-[#002147]"
                            checked={previewData.results.length > 0 && previewData.results.every(r => selectedResultIds.includes(r._id))}
                            onChange={(e) => setSelectedResultIds(e.target.checked ? previewData.results.map(r => r._id) : [])}
                          />
                          Roll No
                        </label>
                      </th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Photo</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">S.No</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Enrolment</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">DOB</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Student (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Student (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Father (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Father (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Paper (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Paper (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Course (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Course (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Year (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Year (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Duration (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Duration (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Mode (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Mode (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">IA Sub Code</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">ME Sub Code</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 text-center whitespace-nowrap">IA Max</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 text-center whitespace-nowrap">ME Max</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 text-center whitespace-nowrap">Max Marks</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-center whitespace-nowrap w-16">IA Marks</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-center whitespace-nowrap w-16">ME Marks</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-center whitespace-nowrap">Total</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-left whitespace-nowrap min-w-[120px]">Remark (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-left whitespace-nowrap min-w-[120px]">Remark (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Res Date (Eng)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Res Date (Hin)</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Sub Code</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Academic Yr</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Part</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Semester</th>
                      <th className="px-3 py-2 border-b font-semibold text-slate-500 whitespace-nowrap">Exam Flag</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-200">
                    {previewData.results.map(r => (
                      <tr key={r._id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-3 py-2 border-r bg-white sticky left-0 z-10 font-mono font-semibold text-[#002147] whitespace-nowrap shadow-[2px_0_5px_rgba(0,0,0,0.05)]">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              aria-label={`Select roll number ${r.rollNo}`}
                              className="w-4 h-4 cursor-pointer accent-[#002147]"
                              checked={selectedResultIds.includes(r._id)}
                              onChange={() => toggleResultSelection(r._id)}
                            />
                            {r.rollNo}
                          </label>
                        </td>
                        <td className="px-3 py-2 border-r text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-1">
                            {r.student?.profileImageId ? (
                              <img 
                                src={
                                  r.student.profileImageId.startsWith('http') || r.student.profileImageId.startsWith('data:')
                                    ? r.student.profileImageId
                                    : `${API_URL}/uploads/${r.student.profileImageId}`
                                }
                                alt="Student" 
                                className="w-8 h-8 rounded-full object-cover border"
                              />
                            ) : (
                              <span className="text-[8px] text-slate-400">No Photo</span>
                            )}
                            {r.status !== 'approved' && (
                              <label className={`cursor-pointer px-2 py-0.5 rounded text-[8px] transition-colors border ${r.student?.profileImageId ? 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50' : 'bg-[#f0f4f8] text-[#002147] border-[#dbe3ed] hover:bg-[#dbe3ed]'}`}>
                                {r.student?.profileImageId ? 'Change' : 'Upload'}
                                <input 
                                  type="file" 
                                  className="hidden" 
                                  accept="image/*"
                                  onChange={(e) => {
                                    if (e.target.files?.[0]) {
                                      handlePhotoUpload(r.student._id, e.target.files[0]);
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 border-r text-slate-400 text-center">{r.sNo}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.enrolmentNo}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.dateOfBirth}</td>
                        <td className="px-3 py-2 border-r font-medium text-slate-800 whitespace-nowrap">{r.candidateNameEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-600 whitespace-nowrap">{r.candidateNameHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-600 whitespace-nowrap">{r.fatherNameEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-600 whitespace-nowrap">{r.fatherNameHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.paperNameEnglish || '—'}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.paperNameHindi || '—'}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.courseNameEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.courseNameHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.courseYearEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.courseYearHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.durationEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.durationHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.modeEnglish}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.modeHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.iaSubCode}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.meSubCode}</td>
                        <td className="px-3 py-2 border-r text-center text-slate-500">{r.iaMaxMarks}</td>
                        <td className="px-3 py-2 border-r text-center text-slate-500">{r.meMaxMarks}</td>
                        <td className="px-3 py-2 border-r text-center text-slate-500 font-semibold">{r.maxMarks}</td>
                        <td className="p-1 border-r bg-[#f0f4f8]/20">
                          <input 
                            type="text" 
                            value={r.iaMarks ?? ''} 
                            onChange={(e) => handlePreviewMarkChange(r._id, 'iaMarks', e.target.value)}
                            disabled={r.iaMarks !== null && r.iaMarks !== undefined && r.iaMarks !== ''}
                            className={`w-full text-center border-slate-200 border rounded-lg p-1.5 focus:ring-1 focus:ring-[#12427a] outline-none transition-all font-mono ${r.iaMarks !== null && r.iaMarks !== undefined && r.iaMarks !== '' ? 'bg-slate-100 cursor-not-allowed text-slate-500' : 'bg-white'}`}
                          />
                        </td>
                        <td className="p-1 border-r bg-[#f0f4f8]/20">
                          <input 
                            type="text" 
                            value={r.meMarks ?? ''} 
                            onChange={(e) => handlePreviewMarkChange(r._id, 'meMarks', e.target.value)}
                            disabled={r.meMarks !== null && r.meMarks !== undefined && r.meMarks !== ''}
                            className={`w-full text-center border-slate-200 border rounded-lg p-1.5 focus:ring-1 focus:ring-[#12427a] outline-none transition-all font-mono ${r.meMarks !== null && r.meMarks !== undefined && r.meMarks !== '' ? 'bg-slate-100 cursor-not-allowed text-slate-500' : 'bg-white'}`}
                          />
                        </td>
                        <td className="px-3 py-2 border-r text-center font-semibold text-[#002147] bg-[#f0f4f8]/50">{r.marksTotal}</td>
                        <td className="p-1 border-r bg-[#f0f4f8]/20">
                          <input 
                            type="text" 
                            value={r.resultRemarkEnglish || ''} 
                            onChange={(e) => handlePreviewRemarkChange(r._id, 'resultRemarkEnglish', e.target.value)}
                            disabled={true}
                            className={`w-full border-slate-200 border rounded-lg p-1.5 outline-none transition-all bg-slate-100 text-slate-500 cursor-not-allowed`}
                          />
                        </td>
                        <td className="p-1 border-r bg-[#f0f4f8]/20">
                          <input 
                            type="text" 
                            value={r.resultRemarkHindi || ''} 
                            onChange={(e) => handlePreviewRemarkChange(r._id, 'resultRemarkHindi', e.target.value)}
                            disabled={true}
                            className={`w-full border-slate-200 border rounded-lg p-1.5 outline-none transition-all bg-slate-100 text-slate-500 cursor-not-allowed`}
                          />
                        </td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{formatDisplayResultDate(r.dateOfResultEnglish)}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.dateOfResultHindi}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.subjectCode}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.academicYear}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.part}</td>
                        <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{r.semester}</td>
                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{r.examFlag}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {isPasswordModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white p-6 rounded-xl w-full max-w-md shadow-2xl">
            <h3 className="text-xl font-semibold mb-2 text-slate-800">Reset Password</h3>
            <p className="text-slate-500 mb-6">Enter a new password for <b>{editingTeacher?.name}</b></p>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={newPassword} 
              onChange={(e) => setNewPassword(e.target.value)} 
              className="w-full border border-slate-300 bg-white p-2.5 text-sm rounded-lg text-slate-900 outline-none focus:ring-1 focus:ring-[#002147] focus:border-[#002147] transition-colors mb-6" 
            />
            <div className="flex gap-3">
              <button onClick={handleChangePassword} className="flex-1 bg-[#002147] text-white py-2.5 rounded-lg text-sm font-semibold hover:bg-[#12427a]">Update Password</button>
              <button onClick={() => setIsPasswordModalOpen(false)} className="flex-1 bg-slate-100 text-slate-600 py-2.5 rounded-lg text-sm font-semibold hover:bg-slate-200">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {previewBatch && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-xl w-full max-w-[95vw] max-h-[90vh] overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <h3 className="text-xl font-semibold text-slate-800">Batch Preview</h3>
                <p className="text-slate-500 text-sm">{previewBatch.programme} · {previewBatch.certs.length} student{previewBatch.certs.length !== 1 ? 's' : ''}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={handleDeleteSelectedDiplomas}
                  disabled={selectedDiplomas.length === 0 || isDeletingDiplomas}
                  title={selectedDiplomas.length === 0 ? 'Tick the students you want to delete' : 'Delete selected certificates'}
                  className="bg-white text-red-700 border border-red-200 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-red-50 transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <TrashIcon className="w-5 h-5" />
                  {isDeletingDiplomas ? 'Deleting...' : `Delete Selected (${selectedDiplomas.length})`}
                </button>
                <button
                  onClick={handleExportDiplomaCSV}
                  className="bg-slate-100 text-slate-700 px-4 py-2 rounded-lg text-sm font-semibold hover:bg-slate-200 transition-all flex items-center gap-2"
                >
                  <CloudArrowUpIcon className="w-5 h-5" />
                  Export CSV
                </button>
                <button
                  onClick={() => setPreviewProgramme(null)}
                  className="p-2 rounded-full hover:bg-slate-100 transition-colors"
                  title="Close"
                >
                  <XMarkIcon className="w-6 h-6 text-slate-400" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-6">
              <div className="inline-block min-w-full align-middle border rounded-xl overflow-hidden shadow-sm">
                <table className="min-w-full text-xs text-left border-separate border-spacing-0">
                  <thead className="bg-slate-50 sticky top-0 z-20 shadow-sm">
                    <tr>
                      <th className="px-3 py-2 border-b border-r bg-slate-50 sticky left-0 z-30 font-semibold text-slate-500 whitespace-nowrap">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label="Select all students"
                            className="w-4 h-4 cursor-pointer accent-[#002147]"
                            checked={selectedDiplomas.length === previewBatch.certs.length}
                            onChange={(e) => setSelectedDiplomaIds(e.target.checked ? previewBatch.certs.map(c => c._id) : [])}
                          />
                          Roll No
                        </label>
                      </th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Certificate No</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">DOB</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Student</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Father</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Course</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Semester</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Part</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Academic Yr</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Session</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Exam Flag</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Res Date</th>
                      {previewPaperSlots.map(i => (
                        <Fragment key={i}>
                          <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap">Paper {i + 1}</th>
                          <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap text-center">P{i + 1} IA</th>
                          <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap text-center">P{i + 1} TH</th>
                          <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap text-center">P{i + 1} PR/PW</th>
                          <th className="px-3 py-2 border-b border-r font-semibold text-slate-500 whitespace-nowrap text-center">P{i + 1} Result</th>
                        </Fragment>
                      ))}
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-center whitespace-nowrap">Max Marks</th>
                      <th className="px-3 py-2 border-b border-r font-semibold text-[#002147] text-center whitespace-nowrap">Total</th>
                      <th className="px-3 py-2 border-b font-semibold text-[#002147] whitespace-nowrap">Division</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-slate-200">
                    {previewBatch.certs.map(c => {
                      const m = c.marksData || {};
                      return (
                        <tr key={c._id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3 py-2 border-r bg-white sticky left-0 z-10 font-mono font-semibold text-[#002147] whitespace-nowrap shadow-[2px_0_5px_rgba(0,0,0,0.05)]">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                aria-label={`Select roll number ${c.rollNo}`}
                                className="w-4 h-4 cursor-pointer accent-[#002147]"
                                checked={selectedDiplomaIds.includes(c._id)}
                                onChange={() => toggleDiplomaSelection(c._id)}
                              />
                              {c.rollNo}
                            </label>
                          </td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.certificateNo}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.dateOfBirth}</td>
                          <td className="px-3 py-2 border-r font-medium text-slate-800 whitespace-nowrap">{c.candidateName}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.fatherName}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.courseName}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.semester}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{m.part}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{c.academicYear}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{m.session}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{m.examFlag}</td>
                          <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{m.dateOfResult}</td>
                          {previewPaperSlots.map(i => {
                            const p = m.papers?.[i] || {};
                            return (
                              <Fragment key={i}>
                                <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap">{[p.code, p.name].filter(Boolean).join(' - ') || '—'}</td>
                                <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap text-center">{p.ia || '—'}</td>
                                <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap text-center">{p.th || '—'}</td>
                                <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap text-center">{p.prpw || '—'}</td>
                                <td className="px-3 py-2 border-r text-slate-500 whitespace-nowrap text-center">{p.result || '—'}</td>
                              </Fragment>
                            );
                          })}
                          <td className="px-3 py-2 border-r text-center text-slate-500 font-semibold">{m.overallMax}</td>
                          <td className="px-3 py-2 border-r text-center font-semibold text-[#002147] bg-[#f0f4f8]/50">{m.overallObt}</td>
                          <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{c.division}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminDashboard;


