import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import CertificateTemplate from './CertificateTemplate';
import StudentHeader from './StudentHeader';
import PhysicalCertificateApply from './PhysicalCertificateApply';
import html2pdf from 'html2pdf.js';
import { useReactToPrint } from 'react-to-print';
import ResultSearch from './ResultDec';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const StudentDashboard = () => {
  const { student, logoutStudent, updateStudent } = useAuth();
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedResult, setSelectedResult] = useState(null);
  const [showDeclaredResults, setShowDeclaredResults] = useState(false);
  const [showPaymentPopup, setShowPaymentPopup] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [pendingPaymentResultId, setPendingPaymentResultId] = useState(null);
  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [toast, setToast] = useState(null); // { message, type: 'success'|'info'|'error' }
  const [physical, setPhysical] = useState(null); // { open, fee, onlineFee, applications }
  const navigate = useNavigate();
  const certificateRef = useRef();

  const handlePrintCertificate = useReactToPrint({
    contentRef: certificateRef,
    documentTitle: `${selectedResult?.rollNo || 'Certificate'}_Certificate`,
  });

  const [isSavingPDF, setIsSavingPDF] = useState(false);
  const isSavingRef = useRef(false);

  const handleDownloadPDF = async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSavingPDF(true);
    const element = certificateRef.current;
    const opt = {
      margin: 0,
      filename: `${selectedResult?.rollNo || 'Certificate'}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        scale: 4,
        useCORS: true,
        allowTaint: true,
        scrollY: 0,
        scrollX: 0,
        letterRendering: true,
        imageTimeout: 0,
        backgroundColor: '#ffffff',
        windowWidth: 794,
      },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true }
    };

    try {
      // 1. Generate PDF blob ONLY ONCE
      const pdfBlob = await html2pdf().set(opt).from(element).output('blob');

      // 2. Download to user's device IMMEDIATELY
      const url = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = opt.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      // 3. Upload to Drive — ONLY if not already saved for this result
      //    Rule: same rollNo + same course (same resultId) → saved ONCE
      //          same rollNo + different course             → saved separately
      const alreadySaved = !!selectedResult?.certificateDriveLatestHash;
      if (alreadySaved) {
        console.log('[Drive] Already saved for this result, skipping upload.');
      } else {
        const token = localStorage.getItem('studentToken');
        const formData = new FormData();
        formData.append('file', pdfBlob, opt.filename);
        formData.append('rollNo', selectedResult?.rollNo);
        formData.append('type', 'certificate');
        formData.append('resultId', selectedResult?._id || '');
        formData.append('certificateNo', selectedResult?.certificateNo || '');

        fetch(`${API_URL}/api/student/save-certificate-to-drive`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${localStorage.getItem('studentToken')}` },
          body: formData
        }).then(async res => {
          if (res.ok) {
            // Mark locally so subsequent downloads in the same session are skipped too
            setResults(prev => prev.map(r =>
              r._id === selectedResult._id
                ? { ...r, certificateDriveLatestHash: 'saved' }
                : r
            ));
            setSelectedResult(prev => ({ ...prev, certificateDriveLatestHash: 'saved' }));
          } else {
            const errorText = await res.text();
            console.error('Drive upload failed:', res.status, errorText);
          }
        }).catch(err => {
          console.error('Drive upload network error:', err);
        });
      }

    } catch (err) {
      console.error('PDF Gen Error:', err);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsSavingPDF(false);
      isSavingRef.current = false;
      setSelectedResult(null);
    }
  };



  useEffect(() => {
    if (selectedResult && certificateRef.current && !isSavingRef.current) {
      const timer = setTimeout(() => {
        handleDownloadPDF();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [selectedResult]);

  useEffect(() => {
    const token = localStorage.getItem('studentToken');
    const storedStudentInfo = localStorage.getItem('studentInfo');
    if (!token) { navigate('/'); return; }
    if (!student?.name && storedStudentInfo) {
      updateStudent(JSON.parse(storedStudentInfo));
    }

    // Check if student is returning from Zoho payment
    const pendingResultId = localStorage.getItem('pendingPaymentResultId');
    if (pendingResultId) {
      localStorage.removeItem('pendingPaymentResultId');
      // We rely on the Zoho Webhook to confirm the payment securely on the server.
      // Fetch results immediately, but it might take a few seconds for the webhook to process.
      fetchResults(token).then(() => {
        showToast('Welcome back! If you completed the payment, your certificate will unlock shortly. Please try downloading again.', 'info');
      });
    } else {
      fetchResults(token);
    }
    fetchPhysical(token);
  }, [navigate, student, updateStudent]);

  // The server checks unpaid applications with Zoho here, so this also picks up
  // a payment the student has just made
  const fetchPhysical = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/student/physical-certificates`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.ok) setPhysical(await response.json());
    } catch (err) {
      console.error('Failed to load physical certificate applications:', err);
    }
  };

  const applyForPhysical = async (certificateId, contact) => {
    const response = await fetch(`${API_URL}/api/student/physical-certificates`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${localStorage.getItem('studentToken')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ certificateId, contact })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    return data.paymentUrl;
  };

  // Auto-dismissing toast helper
  const showToast = (message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 6000);
  };

  const fetchResults = async (token) => {
    try {
      const response = await fetch(`${API_URL}/api/student/results`, {
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
      });
      if (response.status === 401) { logoutStudent(); navigate('/'); return; }
      const data = await response.json();
      if (response.ok) { setResults(data); } else { setError(data.message); }
    } catch (error) {
      setError('Failed to fetch results');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadCertificate = async (resultId) => {
    try {
      const token = localStorage.getItem('studentToken');
      const response = await fetch(`${API_URL}/api/student/certificate/${resultId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (response.status === 401) { logoutStudent(); navigate('/'); return; }
      if (response.ok) {
        const data = await response.json();
        // Merge cert data with the original result record so that _id,
        // certificateDriveLatestHash etc. are available for the Drive upload guard
        const originalResult = results.find(r => r._id === resultId);
        setSelectedResult({
          ...(originalResult || {}),
          ...data,
          _id: resultId,  // always keep the real resultId
        });
      } else if (response.status === 403) {
        const data = await response.json();
        if (data.requiresPayment) {
          setPaymentError('');
          setPaymentMessage(data.message);
          setPendingPaymentResultId(resultId);
          setShowPaymentPopup(true);
        } else {
          setError(data.message || 'Access denied');
        }
      } else {
        setError('Failed to download certificate');
      }
    } catch (error) {
      setError('Failed to download certificate');
    }
  };

  const payForCertificate = async () => {
    setPaymentError('');
    setIsStartingPayment(true);
    try {
      const response = await fetch(`${API_URL}/api/student/online-certificate/pay`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('studentToken')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultId: pendingPaymentResultId })
      });
      const data = await response.json();
      if (response.ok) {
        localStorage.setItem('pendingPaymentResultId', pendingPaymentResultId);
        // Same tab, so Zoho can send the student back to this page
        window.location.href = data.paymentUrl;
        return;
      }
      setPaymentError(data.message || 'Could not start the payment. Please try again.');
    } catch (err) {
      setPaymentError('Could not reach the server. Please try again.');
    }
    setIsStartingPayment(false);
  };

  const handleLogout = () => { logoutStudent(); navigate('/'); };

  if (loading) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
    </div>
  );

  const failedStatuses = ["r.a.", "result awaited", "ab", "absent", "e.r.", "essential repeat", "ra", "a.b.", "r.a", "a.b", "e.r", "er", "failed"];

  return (
    <div className="min-h-screen bg-gray-50">
      <StudentHeader />

      <nav className="bg-gradient-to-r from-green-800 via-green-700 to-green-800 p-2 shadow-lg border-b border-white/20 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex flex-row justify-between items-center">
            <div className="flex space-x-6">
              <button onClick={() => setShowDeclaredResults(false)}
                className={`text-white hover:text-green-200 transition-colors flex items-center gap-2 text-sm ${!showDeclaredResults ? 'font-bold underline' : ''}`}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                </svg>
                Dashboard
              </button>
              <button onClick={() => setShowDeclaredResults(true)}
                className={`text-white hover:text-green-200 transition-colors flex items-center gap-2 text-sm ${showDeclaredResults ? 'font-bold underline' : ''}`}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                List of Declared Results
              </button>
            </div>
            <div className="flex items-center gap-4">
              <span className="hidden sm:block text-white text-sm">Welcome, <span className="font-semibold">{student?.name}</span></span>
              <button onClick={handleLogout} className="bg-red-500 hover:bg-red-600 text-white px-3 py-1 rounded text-xs transition duration-150">Logout</button>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
        {showDeclaredResults ? (
          <div className="bg-white rounded-xl shadow-lg p-6 border border-gray-100">
            <ResultSearch />
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 bg-green-100 rounded-full flex items-center justify-center text-green-700 text-2xl font-bold">
                  {student?.name?.charAt(0)}
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-800">{student?.name}</h2>
                  <p className="text-gray-500 text-sm">Student ID: {student?.rollNo}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <div className="px-4 py-2 bg-blue-50 border border-blue-100 rounded-lg text-sm text-blue-700">
                  <span className="font-semibold">Roll No:</span> {student?.rollNo}
                </div>
                {student?.enrolmentNo && (
                  <div className="px-4 py-2 bg-indigo-50 border border-indigo-100 rounded-lg text-sm text-indigo-700">
                    <span className="font-semibold">Enrolment:</span> {student?.enrolmentNo}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-gray-100">
              <div className="px-6 py-4 bg-gray-50 border-b border-gray-100">
                <h3 className="text-lg font-bold text-gray-800">Your Academic Results</h3>
              </div>
              {error ? (
                <div className="p-6 text-center text-red-500 bg-red-50">{error}</div>
              ) : results.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Subject</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Marks Obtained</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Marks</th>
                        <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Result Status</th>
                        <th className="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Action</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {results.map((result) => {
                        const isPassed = !failedStatuses.includes(result.resultRemarkEnglish?.toLowerCase().trim());
                        return (
                          <tr key={result._id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{result.subject}</td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">{result.marksTotal}</td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">{result.maxMarks}</td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${!isPassed ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>
                                {result.resultRemarkEnglish}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm">
                              {isPassed && (
                                <button onClick={() => handleDownloadCertificate(result._id)}
                                  className="text-blue-600 hover:text-blue-800 font-medium inline-flex items-center gap-1">
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                  </svg>
                                  Download
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-12 text-center text-gray-500">
                  <svg className="mx-auto h-12 w-12 text-gray-400 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-lg">No results found for your account.</p>
                  <p className="text-sm">Please contact the administrator if you believe this is an error.</p>
                </div>
              )}
            </div>

            {results.some(r => !failedStatuses.includes(r.resultRemarkEnglish?.toLowerCase().trim())) && (() => {
              // Must match backend FREE_PERIOD_DAYS
                const FREE_PERIOD_MINUTES = 180 * 24 * 60;
  
                const parseResultDate = (dateStr, fallback) => {
                  let d = null;
                  if (dateStr) {
                    let str = String(dateStr).trim();
                    if (/^\d{5}$/.test(str)) {
                      d = new Date(Math.round((parseInt(str, 10) - 25569) * 86400 * 1000));
                    } else {
                      const parts = str.split(/[-/]/);
                      if (parts.length === 3) {
                        d = new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
                      } else {
                        str = str.replace(/(\d+)(st|nd|rd|th)/, '$1');
                        d = new Date(str);
                      }
                    }
                  }
                  if (isNaN(d?.getTime())) {
                    d = fallback;
                  }
                  return d;
                };
                
                // The admin has set the fee to 0, so downloads never lock
                const alwaysFree = physical?.onlineFee === 0;

                const getDownloadStatus = (result) => {
                  if (alwaysFree) return { status: 'always_free' };
                  const now = new Date();
                  const fallback = result.createdAt ? new Date(result.createdAt) : now;
                  const resultDate = parseResultDate(result.dateOfResultEnglish, fallback);
  
                  if (result.paymentStatus === 'paid' && result.lastPaidAt) {
                    const paidElapsed = Math.floor((now - new Date(result.lastPaidAt)) / (1000 * 60));
                    const remaining = FREE_PERIOD_MINUTES - Math.max(0, paidElapsed);
                    if (remaining > 0) {
                      return { status: 'paid', remaining, transactionId: result.transactionId };
                    }
                    return { status: 'expired' };
                  }
  
                  const freeElapsed = Math.floor((now - resultDate) / (1000 * 60));
                  const remaining = FREE_PERIOD_MINUTES - Math.max(0, freeElapsed);
                  if (remaining > 0) {
                    return { status: 'free', remaining };
                  }
                  return { status: 'expired' };
                };
  
                const formatRemainingDays = (minutes) => {
                  if (minutes >= 1440) {
                    const days = Math.floor(minutes / 1440);
                    return `${days} day${days !== 1 ? 's' : ''}`;
                  }
                  if (minutes >= 60) {
                    const hours = Math.floor(minutes / 60);
                    return `${hours} hour${hours !== 1 ? 's' : ''}`;
                  }
                  return `${minutes} min`;
                };

                const formatRemaining = (minutes) => {
                  return `${formatRemainingDays(minutes)} remaining`;
                };

              return (
              <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
                <div className="px-6 py-4 bg-green-50 border-b border-green-100">
                  <h3 className="text-lg font-bold text-green-800 flex items-center gap-2">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
                    </svg>
                    Available Certificates
                  </h3>
                </div>
                <div className="p-6 grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {results.filter(r => !failedStatuses.includes(r.resultRemarkEnglish?.toLowerCase().trim())).map((result) => {
                    const dlStatus = getDownloadStatus(result);
                    return (
                      <div key={result._id} className="border border-gray-100 rounded-lg p-4 bg-gray-50 flex flex-col justify-between hover:border-green-300 transition-colors">
                        <div>
                          <div className="flex justify-between items-start mb-1">
                            <h4 className="font-bold text-gray-800">{result.subject}</h4>
                            {(result.certificateNo || (result.sNo !== undefined && result.sNo !== null && result.sNo !== 0)) && (
                              <span className="text-[10px] bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded font-mono">
                                {result.sNo
                                  ? `VMI-${student?.rollNo || result.rollNo}-${result.sNo}`
                                  : (() => {
                                      const certNo = result.certificateNo;
                                      const roll = student?.rollNo;
                                      if (!certNo || certNo.includes('-') || !roll || certNo.length <= 4) return certNo;
                                      const seqNum = parseInt(certNo.substring(4), 10);
                                      return !isNaN(seqNum) ? `VMI-${roll}-${seqNum}` : certNo;
                                    })()}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-[11.5px] text-gray-500 mb-3 leading-relaxed">
                            {alwaysFree ? 'Certificate available for download.' : result.paymentStatus === 'paid' && result.lastPaidAt
                              ? `Certificate available for download for 180 days from payment date ${new Date(result.lastPaidAt).toLocaleDateString('en-GB').replace(/\//g, '-')}.`
                              : `Certificate available for download for 180 days from date of result ${parseResultDate(result.dateOfResultEnglish, result.createdAt ? new Date(result.createdAt) : new Date()).toLocaleDateString('en-GB').replace(/\//g, '-')}.`}
                          </p>
                        </div>
                          <button onClick={() => handleDownloadCertificate(result._id)}
                            className="w-full bg-green-600 text-white py-2 px-4 rounded-md hover:bg-green-700 flex items-center justify-center gap-2 text-sm transition-colors shadow-sm">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                            Download Certificate
                          </button>

                        {/* Payment Status */}
                        <div className="mt-3 pt-3 border-t border-gray-100">
                          {dlStatus.status === 'always_free' ? null : dlStatus.status === 'paid' ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <svg className="w-3.5 h-3.5 text-green-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-xs font-medium text-green-700">Paid</span>
                                {dlStatus.remaining && (
                                  <span className="text-xs text-gray-400 ml-auto">{formatRemaining(dlStatus.remaining)}</span>
                                )}
                              </div>
                              {dlStatus.transactionId && (
                                <p className="text-[10px] text-gray-400 font-mono pl-5">Txn: {dlStatus.transactionId}</p>
                              )}
                            </div>
                          ) : dlStatus.status === 'expired' ? (
                            <div className="flex items-center gap-1.5">
                              <svg className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                              </svg>
                              <span className="text-xs font-medium text-amber-600">Unpaid — Payment required</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <svg className="w-3.5 h-3.5 text-blue-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              <span className="text-xs text-blue-600">
                                {dlStatus.remaining
                                  ? `Certificate downloadable for ${formatRemainingDays(dlStatus.remaining)}; a fee applies thereafter.`
                                  : 'Certificate downloadable for 180 days; a fee applies thereafter.'}
                              </span>
                            </div>
                          )}
                        </div>

                        {physical && (
                          <PhysicalCertificateApply
                            open={physical.open}
                            fee={physical.fee}
                            application={physical.applications.find(a => a.certificateId === result._id)}
                            defaultName={result.candidateNameEnglish}
                            onApply={(contact) => applyForPhysical(result._id, contact)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              );
            })()}

            <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
              <h3 className="text-lg font-bold text-gray-800 mb-4">Important Instructions</h3>
              <ul className="space-y-2 text-sm text-gray-600 list-disc pl-5">
                <li>The results displayed are subject to verification and correction by the examination department.</li>
                <li>In case of any discrepancy (RA, AB, ER), please contact the Examination Branch within 10 working days.</li>
                <li>Digital certificates are for immediate reference. Official hard copies can be requested under Available Certificates.</li>
                <li>Keep your roll number and login credentials confidential.</li>
              </ul>
            </div>
          </div>
        )}
      </main>

      {/* Hidden Certificate Template for PDF Generation */}
      {selectedResult && (
        <div style={{ position: 'absolute', top: '-9999px', left: '-9999px' }}>
          <div ref={certificateRef} id="printableContent" className="bg-white">
            <CertificateTemplate certificateData={selectedResult} student={student} />
          </div>
        </div>
      )}

      {/* Loading Overlay for Generation */}
      {isSavingPDF && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 z-50">
          <div className="bg-white rounded-xl p-6 shadow-2xl flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600"></div>
            <p className="text-gray-800 font-medium">Generating your certificate...</p>
          </div>
        </div>
      )}
      
      {showPaymentPopup && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[60]">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-yellow-100 mb-4">
              <svg className="h-6 w-6 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">Payment Required</h3>
            <p className="text-sm text-gray-500 mb-6">{paymentMessage}</p>
            {paymentError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{paymentError}</p>}
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => setShowPaymentPopup(false)}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-medium text-sm"
              >
                Cancel
              </button>
              <button
                onClick={payForCertificate}
                disabled={isStartingPayment}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-medium text-sm flex items-center gap-2 disabled:opacity-50"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                {isStartingPayment ? 'Opening payment page...' : 'Proceed to Pay'}
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="bg-white border-t border-gray-100 py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 text-center">
          <p className="text-sm text-gray-500">
            © {new Date().getFullYear()} Varahamihira Multidiscipilinary Institute. All Rights Reserved.
          </p>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div className={`fixed bottom-6 right-6 z-[100] flex items-start gap-3 px-5 py-4 rounded-xl shadow-2xl max-w-sm w-full border transition-all duration-300
          ${toast.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : ''}
          ${toast.type === 'info'    ? 'bg-blue-50 border-blue-200 text-blue-800'    : ''}
          ${toast.type === 'error'   ? 'bg-red-50 border-red-200 text-red-800'       : ''}
        `}>
          {/* Icon */}
          <div className="shrink-0 mt-0.5">
            {toast.type === 'success' && (
              <svg className="w-5 h-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
              </svg>
            )}
            {toast.type === 'info' && (
              <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            )}
            {toast.type === 'error' && (
              <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
          </div>
          {/* Message */}
          <p className="text-sm font-medium flex-1">{toast.message}</p>
          {/* Close */}
          <button onClick={() => setToast(null)} className="shrink-0 opacity-60 hover:opacity-100 transition-opacity">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
    </div>

  );
};

export default StudentDashboard;
