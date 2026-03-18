// src/components/PrescriptionsList.js
import React, { useState, useEffect } from "react";
import axios from "axios";

const API_URL =
  process.env.REACT_APP_API_URL ||
  "https://0lxxigdzgk.execute-api.ap-southeast-1.amazonaws.com";

function PrescriptionsList() {
  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [prescriptions, setPrescriptions] = useState([]);
  const [selectedPrescription, setSelectedPrescription] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingPatients, setLoadingPatients] = useState(false);
  const [error, setError] = useState("");

  // Fetch patients on component mount
  useEffect(() => {
    fetchPatients();
  }, []);

  // Fetch prescriptions when patient is selected
  useEffect(() => {
    if (selectedPatientId) {
      fetchPrescriptions();
    } else {
      setPrescriptions([]);
      setSelectedPrescription(null);
    }
  }, [selectedPatientId]);

  const fetchPatients = async () => {
    setLoadingPatients(true);
    try {
      const token = localStorage.getItem("idToken");
      const response = await axios.get(`${API_URL}/patients/search`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.data.success) {
        const patientsData =
          response.data.data?.patients || response.data.data || [];
        setPatients(patientsData);
      }
    } catch (err) {
      console.error("Failed to fetch patients:", err);
      setError("Failed to load patients");
    } finally {
      setLoadingPatients(false);
    }
  };

  const fetchPrescriptions = async () => {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("idToken");
      const response = await axios.get(
        `${API_URL}/prescriptions/patient/${selectedPatientId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        setPrescriptions(response.data.data.prescriptions || []);
      }
    } catch (err) {
      console.error("Failed to fetch prescriptions:", err);
      setError("Failed to load prescriptions");
    } finally {
      setLoading(false);
    }
  };

  const fetchPrescriptionDetails = async (prescriptionId) => {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("idToken");
      const response = await axios.get(
        `${API_URL}/prescriptions/${prescriptionId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (response.data.success) {
        setSelectedPrescription(response.data.data);
      }
    } catch (err) {
      console.error("Failed to fetch prescription details:", err);
      setError("Failed to load prescription details");
    } finally {
      setLoading(false);
    }
  };

  const handleViewPrescription = (prescriptionId) => {
    fetchPrescriptionDetails(prescriptionId);
  };

  const handleCloseDetails = () => {
    setSelectedPrescription(null);
  };

  return (
    <div className="space-y-6">
      {/* Patient Selection */}
      <div className="bg-gray-50 p-4 rounded-lg">
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Select Patient:
        </label>
        <select
          value={selectedPatientId}
          onChange={(e) => setSelectedPatientId(e.target.value)}
          disabled={loadingPatients}
          className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 focus:border-purple-500 disabled:bg-gray-100"
        >
          <option value="">
            {loadingPatients ? "Loading patients..." : "-- Select a patient --"}
          </option>
          {patients.map((patient) => (
            <option key={patient.patient_id} value={patient.patient_id}>
              {patient.full_name} - DOB:{" "}
              {new Date(patient.date_of_birth).toLocaleDateString()}
            </option>
          ))}
        </select>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="text-center py-8">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600"></div>
          <p className="text-gray-600 mt-2">Loading prescriptions...</p>
        </div>
      )}

      {/* No Patient Selected */}
      {!selectedPatientId && !loading && (
        <div className="text-center py-12 text-gray-500">
          <svg
            className="w-16 h-16 mx-auto mb-4 text-gray-300"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
            />
          </svg>
          <p className="text-lg mb-2">Select a patient to view prescriptions</p>
        </div>
      )}

      {/* Prescriptions List */}
      {selectedPatientId && !loading && prescriptions.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          <svg
            className="w-16 h-16 mx-auto mb-4 text-gray-300"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
            />
          </svg>
          <p className="text-lg mb-2">No prescriptions found</p>
          <p className="text-sm">This patient has no prescription history</p>
        </div>
      )}

      {/* Prescriptions Table */}
      {selectedPatientId &&
        !loading &&
        prescriptions.length > 0 &&
        !selectedPrescription && (
          <div className="bg-white rounded-lg shadow overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-purple-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Doctor
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Medications
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-700 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {prescriptions.map((prescription) => (
                    <tr
                      key={prescription.prescription_id}
                      className="hover:bg-gray-50"
                    >
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {new Date(
                          prescription.prescription_date
                        ).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {prescription.doctor_name}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {prescription.medication_count} medication(s)
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                            prescription.status === "active"
                              ? "bg-green-100 text-green-800"
                              : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {prescription.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        <button
                          onClick={() =>
                            handleViewPrescription(prescription.prescription_id)
                          }
                          className="text-purple-600 hover:text-purple-900 font-medium"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      {/* Prescription Details Modal */}
      {selectedPrescription && (
        <div className="bg-white rounded-lg shadow-lg border-2 border-purple-200 p-6">
          <div className="flex justify-between items-start mb-6">
            <h3 className="text-2xl font-bold text-gray-900">
              Prescription Details
            </h3>
            <button
              onClick={handleCloseDetails}
              className="text-gray-400 hover:text-gray-600"
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>

          {/* Prescription Info */}
          <div className="grid grid-cols-2 gap-4 mb-6 bg-purple-50 p-4 rounded-lg">
            <div>
              <p className="text-sm text-gray-600">Patient Name</p>
              <p className="font-semibold text-gray-900">
                {selectedPrescription.patient_name}
              </p>
            </div>
            <div>
              <p className="text-sm text-gray-600">Prescription Date</p>
              <p className="font-semibold text-gray-900">
                {new Date(
                  selectedPrescription.prescription_date
                ).toLocaleDateString()}
              </p>
            </div>
            <div>
              <p className="text-sm text-gray-600">Prescribed By</p>
              <p className="font-semibold text-gray-900">
                {selectedPrescription.doctor_name}
              </p>
            </div>
            <div>
              <p className="text-sm text-gray-600">Status</p>
              <span
                className={`px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                  selectedPrescription.status === "active"
                    ? "bg-green-100 text-green-800"
                    : "bg-gray-100 text-gray-800"
                }`}
              >
                {selectedPrescription.status}
              </span>
            </div>
          </div>

          {/* Medications List */}
          <div className="mb-6">
            <h4 className="text-lg font-semibold text-gray-900 mb-3">
              Medications ({selectedPrescription.medications?.length || 0})
            </h4>
            <div className="space-y-3">
              {selectedPrescription.medications?.map((medication, index) => (
                <div
                  key={medication.medication_id}
                  className="border border-gray-200 rounded-lg p-4 bg-white"
                >
                  <div className="flex items-start justify-between mb-2">
                    <h5 className="font-semibold text-gray-900 text-lg">
                      {index + 1}. {medication.medication_name}
                    </h5>
                    <span className="text-sm text-purple-600 font-medium">
                      {medication.dosage}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    {medication.frequency && (
                      <div>
                        <span className="text-gray-600">Frequency:</span>
                        <span className="ml-2 font-medium text-gray-900">
                          {medication.frequency}
                        </span>
                      </div>
                    )}
                    {medication.duration && (
                      <div>
                        <span className="text-gray-600">Duration:</span>
                        <span className="ml-2 font-medium text-gray-900">
                          {medication.duration}
                        </span>
                      </div>
                    )}
                    {medication.quantity && (
                      <div>
                        <span className="text-gray-600">Quantity:</span>
                        <span className="ml-2 font-medium text-gray-900">
                          {medication.quantity}
                        </span>
                      </div>
                    )}
                  </div>

                  {medication.instructions && (
                    <div className="mt-2 pt-2 border-t border-gray-100">
                      <p className="text-sm text-gray-600">
                        <span className="font-medium">Instructions:</span>{" "}
                        {medication.instructions}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Prescription Notes */}
          {selectedPrescription.notes && (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded">
              <h4 className="text-sm font-semibold text-gray-900 mb-2">
                Doctor's Notes
              </h4>
              <p className="text-sm text-gray-700">
                {selectedPrescription.notes}
              </p>
            </div>
          )}

          {/* Close Button */}
          <div className="mt-6 flex justify-end">
            <button
              onClick={handleCloseDetails}
              className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default PrescriptionsList;
