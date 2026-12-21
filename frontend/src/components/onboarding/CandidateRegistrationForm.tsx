import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Loader2, RefreshCw, VideoOff, User, MapPin, Briefcase, FileText, UploadCloud, Fingerprint, Globe, Check } from 'lucide-react';
import { LoadingSpinner } from '../ui';

interface CandidateRegistrationFormProps {
  cid: number;
  token: string;
}

interface RegistrationPayload {
  candidate_email: string;
  first_name: string;
  last_name?: string;
  contact_number: string;
  candidate_photo: string;
  aadhar?: string;
  dob: string;
  fathers_name: string;
  address: string;
  city: string;
  pincode: string;
  county: string;
  right_to_work: boolean;
  source: string;
  resume?: string;
}

export const CandidateRegistrationForm: React.FC<CandidateRegistrationFormProps> = ({
  cid,
  token,
}) => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [aadhar, setAadhar] = useState('');
  const [dob, setDob] = useState('');
  const [fathersName, setFathersName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [county, setCounty] = useState('');
  const [rightToWork, setRightToWork] = useState<boolean | null>(null);
  const [source, setSource] = useState('');
  const [resumeBase64, setResumeBase64] = useState<string | null>(null);
  const [resumeFileName, setResumeFileName] = useState<string | null>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [candidateEmail, setCandidateEmail] = useState('');
  const [isValidating, setIsValidating] = useState(true);

  const handleResumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.type !== 'application/pdf') {
        setError('Only PDF files are allowed for resume upload.');
        setResumeBase64(null);
        setResumeFileName(null);
        return;
      }
      setResumeFileName(file.name);
      const reader = new FileReader();
      reader.onloadend = () => {
        setResumeBase64(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const response = await fetch(
          `/api/onboarding/candidate/registration-status?cid=${cid}&token=${encodeURIComponent(token)}`
        );
        const data = await response.json();
        if (response.ok && data.success) {
          if (data.data.registered) {
            setSuccess(true);
          }
        } else {
          setError(data.message || 'Invalid registration link.');
        }
      } catch (err) {
        console.error('Error checking registration status:', err);
        setError('A network error occurred while validating the registration link.');
      } finally {
        setIsValidating(false);
      }
    };

    checkStatus();
  }, [cid, token]);

  const startCamera = async () => {
    setError(null);
    setIsStartingCamera(true);

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access is not supported in this browser.');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsCameraActive(true);
    } catch (err) {
      console.error('Camera access error:', err);
      setError('Unable to access the camera. Please allow camera permission and try again.');
    } finally {
      setIsStartingCamera(false);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) {
      setError('Camera preview is not ready yet. Please try again.');
      return;
    }

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;

    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);

    const image = canvas.toDataURL('image/jpeg', 0.85);
    setPhotoPreview(image);
    stopCamera();

    // Shutter flash feedback
    const flash = document.createElement('div');
    flash.setAttribute(
      'style',
      'position:fixed;inset:0;background:#fff;z-index:9999;pointer-events:none;opacity:0.9;transition:opacity 300ms ease-out',
    );
    document.body.appendChild(flash);
    requestAnimationFrame(() => {
      flash.style.opacity = '0';
      setTimeout(() => flash.remove(), 320);
    });
  };

  const retakePhoto = async () => {
    setPhotoPreview(null);
    await startCamera();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    if (!photoPreview) {
      setIsSubmitting(false);
      setError('Please capture your photo before completing registration.');
      return;
    }

    if (!/^\d{10}$/.test(contactNumber)) {
      setIsSubmitting(false);
      setError('Contact number must be exactly 10 digits.');
      return;
    }

    if (!dob) {
      setIsSubmitting(false);
      setError('Date of Birth is required.');
      return;
    }

    if (!fathersName.trim()) {
      setIsSubmitting(false);
      setError("Father's Name is required.");
      return;
    }

    if (!address.trim()) {
      setIsSubmitting(false);
      setError('Address is required.');
      return;
    }

    if (!city.trim()) {
      setIsSubmitting(false);
      setError('City is required.');
      return;
    }

    if (!pincode.trim()) {
      setIsSubmitting(false);
      setError('Pincode is required.');
      return;
    }

    if (!/^\d{6}$/.test(pincode)) {
      setIsSubmitting(false);
      setError('Pincode must be exactly 6 digits.');
      return;
    }

    if (aadhar.trim() && !/^\d{12}$/.test(aadhar.trim())) {
      setIsSubmitting(false);
      setError('Aadhar number must be exactly 12 digits.');
      return;
    }

    if (!county.trim()) {
      setIsSubmitting(false);
      setError('County is required.');
      return;
    }

    if (rightToWork === null) {
      setIsSubmitting(false);
      setError('Please specify if you have Right to Work in the country.');
      return;
    }

    if (!source) {
      setIsSubmitting(false);
      setError('Please select how you heard about us (Source).');
      return;
    }

    const payload: RegistrationPayload = {
      candidate_email: candidateEmail.trim(),
      first_name: firstName.trim(),
      last_name: lastName.trim() || undefined,
      contact_number: contactNumber.trim(),
      candidate_photo: photoPreview,
      aadhar: aadhar.trim() || undefined,
      dob: dob,
      fathers_name: fathersName.trim(),
      address: address.trim(),
      city: city.trim(),
      pincode: pincode.trim(),
      county: county.trim(),
      right_to_work: rightToWork,
      source: source,
      resume: resumeBase64 ?? undefined,
    };

    try {
      const response = await fetch(
        `/api/onboarding/candidate/complete-registration?cid=${cid}&token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json();

      if (response.ok && data.success) {
        setSuccess(true);
        setFirstName('');
        setLastName('');
        setContactNumber('');
        setAadhar('');
        setDob('');
        setFathersName('');
        setAddress('');
        setCity('');
        setPincode('');
        setCounty('');
        setRightToWork(null);
        setSource('');
        setResumeBase64(null);
        setResumeFileName(null);
        setPhotoPreview(null);
        stopCamera();
      } else {
        if (response.status === 410) {
          setError('Registration link has expired. Please contact the HR team to request a new link.');
        } else if (response.status === 404) {
          setError('Invalid registration link. Please check and try again.');
        } else {
          setError(data.message || 'Failed to complete registration. Please try again.');
        }
      }
    } catch (err) {
      setError('A network error occurred. Please try again.');
      console.error('Registration error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isValidating) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <LoadingSpinner label="Validating registration link..." />
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 md:p-8 bg-[var(--canvas)] animate-fade-in">
        <div className="bg-white rounded-xl border border-[#E5E9F0] shadow-[var(--shadow-2)] overflow-hidden max-w-md w-full">
          <div className="px-6 py-10 md:p-8 text-center flex flex-col items-center">
            <div className="w-12 h-12 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-center text-emerald-600 mb-5 animate-pop-in">
              <CheckCircle2 size={24} />
            </div>

            <h1 className="font-heading text-xl font-semibold text-[#0B1F3A] tracking-tight mb-2">
              Registration Completed
            </h1>

            <p className="text-sm text-slate-500 leading-relaxed">
              Your registration has been completed successfully. You can remain on this page until you are ready to leave.
            </p>

            {candidateEmail && (
              <p className="text-sm text-slate-500 leading-relaxed mt-3">
                Your test link has been sent to <span className="font-semibold text-[#0B1F3A]">{candidateEmail}</span>.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 md:p-8 bg-[var(--canvas)]">
      <div className="bg-white rounded-xl border border-[#E5E9F0] shadow-[var(--shadow-2)] overflow-hidden max-w-2xl w-full relative animate-fade-up">
        <div className="px-6 py-8 md:p-9">
          <div className="mb-8 pb-6 border-b border-[#E5E9F0]">
            <h1 className="font-heading text-xl sm:text-2xl font-semibold text-[#0B1F3A] tracking-tight">
              Complete Your Profile
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Please finalize your registration details to begin the assessment.
            </p>
          </div>

          {error && (
            <div className="mb-6 bg-rose-50 border border-rose-200 text-rose-700 p-3.5 rounded-lg flex items-start gap-2.5 text-xs font-medium animate-shake" role="alert">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-8">
            
            {/* Section 1: Profile Photo */}
            <div className="bg-slate-50/50 p-5 rounded-xl border border-slate-100">
              <div className="flex items-center justify-between gap-3 mb-4">
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Camera size={16} className="text-blue-500" />
                  Profile Photo <span className="text-red-500">*</span>
                </label>
                {photoPreview && (
                  <button
                    type="button"
                    onClick={retakePhoto}
                    disabled={isSubmitting || isStartingCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition-all disabled:opacity-50"
                  >
                    <RefreshCw size={14} />
                    Retake Photo
                  </button>
                )}
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-900 aspect-[4/3] max-w-sm mx-auto shadow-inner relative group">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Captured candidate"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`h-full w-full object-cover ${
                      isCameraActive ? 'block' : 'hidden'
                    }`}
                  />
                )}

                {!photoPreview && !isCameraActive && (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center text-slate-400">
                    <div className="p-3 bg-slate-800/80 rounded-full text-slate-300">
                      <VideoOff size={28} />
                    </div>
                    <p className="text-sm font-medium">Camera is currently inactive</p>
                  </div>
                )}

                {/* Face-guide frame: four pulsing corner brackets + scanning line */}
                {isCameraActive && !photoPreview && (
                  <div aria-hidden className="pointer-events-none absolute inset-0">
                    <div className="scan-line"></div>
                    {(
                      <>
                        <span className="absolute left-4 top-4 h-8 w-8 rounded-tl-lg border-l-2 border-t-2 border-white/70 corner-pulse" style={{ animationDelay: '0ms' }} />
                        <span className="absolute right-4 top-4 h-8 w-8 rounded-tr-lg border-r-2 border-t-2 border-white/70 corner-pulse" style={{ animationDelay: '150ms' }} />
                        <span className="absolute bottom-4 left-4 h-8 w-8 rounded-bl-lg border-b-2 border-l-2 border-white/70 corner-pulse" style={{ animationDelay: '300ms' }} />
                        <span className="absolute bottom-4 right-4 h-8 w-8 rounded-br-lg border-b-2 border-r-2 border-white/70 corner-pulse" style={{ animationDelay: '450ms' }} />
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex justify-center max-w-sm mx-auto">
                {!isCameraActive && !photoPreview && (
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={isSubmitting || isStartingCamera}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 hover:bg-blue-50 px-4 py-2.5 text-sm font-semibold text-blue-600 hover:text-blue-700 active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    {isStartingCamera ? (
                      <Loader2 className="animate-spin" size={16} />
                    ) : (
                      <Camera size={16} />
                    )}
                    Activate Web Camera
                  </button>
                )}

                {isCameraActive && (
                  <button
                    type="button"
                    onClick={capturePhoto}
                    disabled={isSubmitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-50"
                  >
                    <Camera size={16} />
                    Capture Photo
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: Personal Details */}
            <div>
              <div className="flex items-center gap-2 pb-2 mb-4 border-b border-slate-100">
                <User size={18} className="text-blue-500" />
                <h2 className="text-base font-bold text-slate-800">Personal Details</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="candidate_email" className="block text-xs font-semibold text-slate-600 mb-1">
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    id="candidate_email"
                    value={candidateEmail}
                    onChange={(e) => setCandidateEmail(e.target.value)}
                    required
                    disabled={isSubmitting}
                    autoComplete="email"
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="Enter the email address used for your invitation"
                  />
                </div>

                <div>
                  <label htmlFor="first_name" className="block text-xs font-semibold text-slate-600 mb-1">
                    First Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="first_name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    required
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="Enter first name"
                  />
                </div>

                <div>
                  <label htmlFor="last_name" className="block text-xs font-semibold text-slate-600 mb-1">
                    Last Name
                  </label>
                  <input
                    type="text"
                    id="last_name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="Enter last name"
                  />
                </div>

                <div>
                  <label htmlFor="dob" className="block text-xs font-semibold text-slate-600 mb-1">
                    Date of Birth <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    id="dob"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    required
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50 text-slate-700"
                  />
                </div>

                <div>
                  <label htmlFor="fathers_name" className="block text-xs font-semibold text-slate-600 mb-1">
                    Father's Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="fathers_name"
                    value={fathersName}
                    onChange={(e) => setFathersName(e.target.value)}
                    required
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="Enter father's name"
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Contact & Address */}
            <div>
              <div className="flex items-center gap-2 pb-2 mb-4 border-b border-slate-100">
                <MapPin size={18} className="text-blue-500" />
                <h2 className="text-base font-bold text-slate-800">Contact & Address</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="contact_number" className="block text-xs font-semibold text-slate-600 mb-1">
                    Contact Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    id="contact_number"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    required
                    disabled={isSubmitting}
                    maxLength={10}
                    inputMode="numeric"
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="+91 98765 43210"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="address" className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Address <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                    disabled={isSubmitting}
                    rows={2}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50 resize-none"
                    placeholder="Enter street name, building number, locality..."
                  />
                </div>

                <div>
                  <label htmlFor="city" className="block text-xs font-semibold text-slate-600 mb-1">
                    City <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    required
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="City"
                  />
                </div>

                <div>
                  <label htmlFor="pincode" className="block text-xs font-semibold text-slate-600 mb-1">
                    Pincode <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="pincode"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                    disabled={isSubmitting}
                    maxLength={6}
                    inputMode="numeric"
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="Pincode"
                  />
                </div>

                <div className="md:col-span-2">
                  <label htmlFor="county" className="block text-xs font-semibold text-slate-600 mb-1">
                    County / State <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="county"
                    value={county}
                    onChange={(e) => setCounty(e.target.value)}
                    required
                    disabled={isSubmitting}
                    className="w-full px-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 disabled:bg-slate-50"
                    placeholder="County or State"
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Eligibility & Source */}
            <div>
              <div className="flex items-center gap-2 pb-2 mb-4 border-b border-slate-100">
                <Briefcase size={18} className="text-blue-500" />
                <h2 className="text-base font-bold text-slate-800">Eligibility & Source</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="md:col-span-2">
                  <label htmlFor="aadhar" className="block text-xs font-semibold text-slate-600 mb-1">
                    Aadhar Card Number <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <div className="relative">
                    <Fingerprint className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 h-4 w-4" />
                    <input
                      type="text"
                      id="aadhar"
                      value={aadhar}
                      onChange={(e) => setAadhar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                      disabled={isSubmitting}
                      maxLength={12}
                      inputMode="numeric"
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50"
                      placeholder="1234 5678 9012"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="source" className="block text-xs font-semibold text-slate-600 mb-1">
                    Where did you hear about us? <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 h-4 w-4 pointer-events-none" />
                    <select
                      id="source"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      required
                      disabled={isSubmitting}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50/50 hover:bg-slate-50 border border-slate-300 focus:border-blue-500 rounded-xl shadow-sm focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm transition-all disabled:opacity-50 appearance-none text-slate-700"
                    >
                      <option value="">Select source</option>
                      <option value="Naukri">Naukri</option>
                      <option value="LinkedIn">LinkedIn</option>
                    </select>
                    <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-xs">&#9662;</div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-2">
                    Right to Work in Country? <span className="text-red-500">*</span>
                  </label>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setRightToWork(true)}
                      disabled={isSubmitting}
                      className={`flex-1 py-2 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                        rightToWork === true
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20'
                          : 'border-slate-300 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {rightToWork === true && <Check size={16} />}
                      Yes, I do
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightToWork(false)}
                      disabled={isSubmitting}
                      className={`flex-1 py-2 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                        rightToWork === false
                          ? 'border-rose-500 bg-rose-50 text-rose-700 ring-2 ring-rose-500/20'
                          : 'border-slate-300 bg-slate-50/50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {rightToWork === false && <Check size={16} />}
                      No, I don't
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 5: Documents */}
            <div>
              <div className="flex items-center gap-2 pb-2 mb-4 border-b border-slate-100">
                <FileText size={18} className="text-blue-500" />
                <h2 className="text-base font-bold text-slate-800">Documents</h2>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Upload Resume (PDF format only) <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                
                <div className="relative group mt-1">
                  <input
                    id="resume-upload"
                    name="resume-upload"
                    type="file"
                    accept="application/pdf"
                    onChange={handleResumeChange}
                    disabled={isSubmitting}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 disabled:cursor-not-allowed"
                  />
                  <div className={`p-6 border-2 border-dashed rounded-xl text-center transition-all ${
                    resumeFileName 
                      ? 'border-emerald-400 bg-emerald-50/20' 
                      : 'border-slate-300 bg-slate-50/50 group-hover:border-blue-400 group-hover:bg-slate-50'
                  }`}>
                    {resumeFileName ? (
                      <div className="space-y-2">
                        <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                          <CheckCircle2 size={24} />
                        </div>
                        <p className="text-sm font-bold text-emerald-800">{resumeFileName}</p>
                        <p className="text-xs text-slate-500">PDF uploaded successfully. Click or drag to replace.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="mx-auto w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 group-hover:text-blue-500 group-hover:bg-blue-50 transition-colors">
                          <UploadCloud size={24} />
                        </div>
                        <p className="text-sm font-semibold text-slate-700">
                          <span className="text-blue-600">Click to upload</span> or drag and drop
                        </p>
                        <p className="text-xs text-slate-400">PDF up to 10MB</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-10 inline-flex justify-center items-center rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-bold text-white shadow-xl shadow-blue-500/25 hover:bg-blue-700 active:scale-[0.99] transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="animate-spin mr-2" size={18} />
                  Saving Profile Details...
                </>
              ) : (
                'Submit & Register'
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-400 mt-6 font-medium">
            By submitting this registration, you agree to proceed with the assessment program.
          </p>
        </div>
      </div>
    </div>
  );
};
