// src/DoctorDashboard.js
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import PatientsList from "./components/PatientsList";
import CreateMedicalRecordForm from "./components/CreateMedicalRecordForm";
import MedicalRecordsList from "./components/MedicalRecordsList";
import CreatePrescriptionForm from "./components/CreatePrescriptionForm";
import PrescriptionsList from "./components/PrescriptionsList";
import BiometricSetup from "./components/BiometricSetup";
import VitalSignsForm from "./components/VitalSignsForm";
import VitalSignsList from "./components/VitalSignsList";
import PatientFiles from "./components/PatientFiles";

function DoctorDashboard() {
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedPatientId, setSelectedPatientId] = useState(null);
  const [patients, setPatients] = useState([]);
  const [showCreateRecord, setShowCreateRecord] = useState(false);
  const [refreshRecords, setRefreshRecords] = useState(0);
  const [showCreatePrescription, setShowCreatePrescription] = useState(false);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const navigate = useNavigate();

  const API_URL =
    process.env.REACT_APP_API_URL ||
    "https://0lxxigdzgk.execute-api.ap-southeast-1.amazonaws.com";

  const [stats, setStats] = useState({
    todayPatients: 0,
    pendingRecords: 0,
    totalPrescriptions: 0,
    thisMonth: 0,
  });
  const [loadingStats, setLoadingStats] = useState(false);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    } else {
      navigate("/");
    }
  }, [navigate]);

  useEffect(() => {
    if (activeTab === "overview") {
      fetchStats();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === "patientFiles") {
      fetchPatients();
    }
  }, [activeTab]);

  const fetchStats = async () => {
    setLoadingStats(true);
    try {
      const token = localStorage.getItem("idToken");
      const response = await axios.get(`${API_URL}/statistics/doctor`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        const data = response.data.data;
        setStats({
          todayPatients: data.todayPatients || 0,
          pendingRecords: 5,
          totalPrescriptions: data.totalPrescriptions || 0,
          thisMonth: data.totalRecords || 0,
        });
      }
    } catch (error) {
      console.error("Failed to fetch stats:", error);
    } finally {
      setLoadingStats(false);
    }
  };

  const fetchPatients = async () => {
    setLoadingPatients(true);
    try {
      const token = localStorage.getItem("idToken");
      if (!token) {
        setPatients([]);
        setLoadingPatients(false);
        return;
      }

      const response = await fetch(`${API_URL}/patients/search`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        setPatients([]);
        setLoadingPatients(false);
        return;
      }

      const data = await response.json();
      let patientsArray = [];

      if (data.success) {
        if (Array.isArray(data.data)) {
          patientsArray = data.data;
        } else if (data.data && Array.isArray(data.data.patients)) {
          patientsArray = data.data.patients;
        } else if (data.data && Array.isArray(data.data.results)) {
          patientsArray = data.data.results;
        } else if (Array.isArray(data)) {
          patientsArray = data;
        } else {
          patientsArray = [];
        }
        setPatients(patientsArray);
      } else {
        setPatients([]);
      }
    } catch (error) {
      console.error(" Error fetching patients:", error);
      setPatients([]);
    } finally {
      setLoadingPatients(false);
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    window.location.href = "/login";
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <header className="bg-blue-600 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <h1 className="text-2xl font-bold">DOCTOR DASHBOARD</h1>
            <p className="text-sm text-blue-100">
              Xin chào, {user?.full_name || user?.name || "Doctor"}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="bg-blue-700 hover:bg-blue-800 px-4 py-2 rounded"
          >
            Logout
          </button>
        </div>
      </header>

      <div className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4">
          <nav className="flex space-x-8 overflow-x-auto">
            {[
              ["overview", "Overview"],
              ["patients", "Patients"],
              ["records", "Medical Records"],
              ["prescriptions", "Prescriptions"],
              ["vitals", "Record Vital Signs"],
              ["vitals-history", "Vital Signs History"],
              ["patientFiles", "Patient Files"],
              ["biometric", "Biometric Setup"],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap ${
                  activeTab === key
                    ? "border-blue-500 text-blue-600"
                    : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {activeTab === "overview" && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
              {[
                [
                  "Today's Patients",
                  loadingStats ? "..." : stats.todayPatients,
                  "text-blue-600",
                ],
                [
                  "Pending Records",
                  loadingStats ? "..." : stats.pendingRecords,
                  "text-orange-600",
                ],
                [
                  "Prescriptions",
                  loadingStats ? "..." : stats.totalPrescriptions,
                  "text-green-600",
                ],
                [
                  "This Month",
                  loadingStats ? "..." : stats.thisMonth,
                  "text-purple-600",
                ],
              ].map(([title, value, color]) => (
                <div key={title} className="bg-white p-6 rounded-lg shadow">
                  <h3 className="text-gray-500 text-sm font-medium">{title}</h3>
                  <p className={`text-3xl font-bold mt-2 ${color}`}>{value}</p>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === "patients" && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-6">
              Patients List
            </h2>
            <PatientsList />
          </div>
        )}

        {activeTab === "records" && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">
                Medical Records
              </h2>
              {!showCreateRecord && (
                <button
                  onClick={() => setShowCreateRecord(true)}
                  className="bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded-lg"
                >
                  + Create New Record
                </button>
              )}
            </div>

            {showCreateRecord ? (
              <CreateMedicalRecordForm
                onSuccess={() => {
                  setShowCreateRecord(false);
                  setRefreshRecords((prev) => prev + 1);
                  alert("Medical record created successfully!");
                }}
                onCancel={() => setShowCreateRecord(false)}
              />
            ) : (
              <MedicalRecordsList key={refreshRecords} />
            )}
          </div>
        )}

        {/*  PRESCRIPTIONS TAB - CÓ VIEW LIST */}
        {activeTab === "prescriptions" && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-gray-800">Prescriptions</h2>
              {!showCreatePrescription && (
                <button
                  onClick={() => setShowCreatePrescription(true)}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg"
                >
                  + Create New Prescription
                </button>
              )}
            </div>

            {showCreatePrescription ? (
              <CreatePrescriptionForm
                onSuccess={() => {
                  setShowCreatePrescription(false);
                  alert("Prescription created successfully!");
                }}
                onCancel={() => setShowCreatePrescription(false)}
              />
            ) : (
              <PrescriptionsList />
            )}
          </div>
        )}

        {activeTab === "vitals" && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="bg-blue-50 border-l-4 border-blue-500 p-4 mb-4">
              <p className="text-blue-700">
                <strong>Record Vital Signs:</strong> Record patient vital signs
                including blood pressure, heart rate, temperature, and more.
              </p>
            </div>
            <VitalSignsForm />
          </div>
        )}

        {activeTab === "vitals-history" && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="bg-blue-50 border-l-4 border-blue-500 p-4 mb-4">
              <p className="text-blue-700">
                <strong>Vital Signs History:</strong> View and track patient
                vital signs over time.
              </p>
            </div>
            <VitalSignsList />
          </div>
        )}

        {activeTab === "patientFiles" && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">
              Patient Files Manager
            </h2>
            <p className="text-gray-600 mb-6">
              Select a patient to view and upload their medical files (X-rays,
              CT scans, lab results, etc.)
            </p>

            {loadingPatients && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                <p className="text-blue-700 text-center">Loading patients...</p>
              </div>
            )}

            {!loadingPatients && patients.length === 0 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-4">
                <p className="text-yellow-700 text-center">
                  No patients available.
                </p>
              </div>
            )}

            {!loadingPatients && patients.length > 0 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-4">
                <p className="text-green-700 text-center">
                  Found {patients.length} patient
                  {patients.length !== 1 ? "s" : ""}
                </p>
              </div>
            )}

            <div className="bg-gray-50 p-4 rounded-lg mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Select Patient:
              </label>
              <select
                value={selectedPatientId || ""}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                disabled={loadingPatients || patients.length === 0}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
              >
                <option value="">
                  {loadingPatients
                    ? "Loading..."
                    : patients.length === 0
                    ? "No patients available"
                    : "-- Choose a patient --"}
                </option>
                {Array.isArray(patients) &&
                  patients.length > 0 &&
                  patients.map((patient) => (
                    <option key={patient.patient_id} value={patient.patient_id}>
                      {patient.full_name} - MRN: {patient.medical_record_number}
                    </option>
                  ))}
              </select>
            </div>

            {selectedPatientId && (
              <PatientFiles patientId={selectedPatientId} />
            )}

            {!selectedPatientId && !loadingPatients && patients.length > 0 && (
              <p className="text-center text-gray-400 italic py-12">
                Please select a patient to view their files
              </p>
            )}
          </div>
        )}

        {activeTab === "biometric" && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-6">
              Biometric Authentication Setup
            </h2>
            <BiometricSetup />
          </div>
        )}
      </main>
    </div>
  );
}

export default DoctorDashboard;
