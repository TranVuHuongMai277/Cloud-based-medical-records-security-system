// handlers/statistics.js - CHỈ LẤY SỐ LIỆU THỰC
const db = require("../config/db");
const { success, error } = require("../utils/response");
const { withAuth } = require("../middleware/auth");

// Admin Overview Stats
const getOverviewStats = withAuth(async (event) => {
  try {
    const user = event.user;
    if (user.role !== "admin") {
      return error("Unauthorized", 403);
    }

    const usersQuery = await db.query(`
      SELECT role, COUNT(*) as count FROM users GROUP BY role
    `);
    const usersByRole = {};
    usersQuery.rows.forEach((row) => {
      usersByRole[row.role] = parseInt(row.count);
    });

    const patientsQuery = await db.query(
      `SELECT COUNT(*) as total FROM patients`
    );
    const totalPatients = parseInt(patientsQuery.rows[0].total);

    const recordsQuery = await db.query(
      `SELECT COUNT(*) as total FROM medical_records`
    );
    const totalRecords = parseInt(recordsQuery.rows[0].total);

    const prescriptionsQuery = await db.query(
      `SELECT COUNT(*) as total FROM prescriptions`
    );
    const totalPrescriptions = parseInt(prescriptionsQuery.rows[0].total);

    const activeUsersQuery = await db.query(`
      SELECT COUNT(*) as total FROM users WHERE last_login > NOW() - INTERVAL '7 days'
    `);
    const activeUsers = parseInt(activeUsersQuery.rows[0].total);

    return success({
      totalPatients,
      totalDoctors: usersByRole.doctor || 0,
      totalNurses: usersByRole.nurse || 0,
      totalReceptionists: usersByRole.receptionist || 0,
      totalRecords,
      totalPrescriptions,
      activeUsers,
    });
  } catch (err) {
    console.error("Get overview stats error:", err);
    return error("Failed to get statistics", 500, err.message);
  }
});

// Doctor Stats
const getDoctorStats = withAuth(async (event) => {
  try {
    const user = event.user;
    if (user.role !== "doctor") {
      return error("Unauthorized", 403);
    }

    const userQuery = await db.query(
      "SELECT user_id FROM users WHERE cognito_sub = $1",
      [user.sub]
    );
    if (userQuery.rows.length === 0) {
      return error("User not found", 404);
    }
    const doctorId = userQuery.rows[0].user_id;

    const patientsQuery = await db.query(
      `SELECT COUNT(DISTINCT patient_id) as total FROM medical_records WHERE doctor_id = $1`,
      [doctorId]
    );
    const totalPatients = parseInt(patientsQuery.rows[0].total);

    const recordsQuery = await db.query(
      `SELECT COUNT(*) as total FROM medical_records WHERE doctor_id = $1`,
      [doctorId]
    );
    const totalRecords = parseInt(recordsQuery.rows[0].total);

    const prescriptionsQuery = await db.query(
      `SELECT COUNT(*) as total FROM prescriptions WHERE prescribed_by = $1`,
      [doctorId]
    );
    const totalPrescriptions = parseInt(prescriptionsQuery.rows[0].total);

    const todayQuery = await db.query(
      `SELECT COUNT(*) as total FROM medical_records WHERE doctor_id = $1 AND DATE(created_at) = CURRENT_DATE`,
      [doctorId]
    );
    const todayPatients = parseInt(todayQuery.rows[0].total);

    return success({
      totalPatients,
      totalRecords,
      totalPrescriptions,
      todayPatients,
    });
  } catch (err) {
    console.error("Get doctor stats error:", err);
    return error("Failed to get statistics", 500, err.message);
  }
});

// Receptionist Stats
const getReceptionistStats = withAuth(async (event) => {
  try {
    const user = event.user;
    if (user.role !== "receptionist") {
      return error("Unauthorized", 403);
    }

    const patientsQuery = await db.query(
      `SELECT COUNT(*) as total FROM patients`
    );
    const totalPatients = parseInt(patientsQuery.rows[0].total);

    const todayQuery = await db.query(
      `SELECT COUNT(*) as total FROM patients WHERE DATE(created_at) = CURRENT_DATE`
    );
    const newToday = parseInt(todayQuery.rows[0].total);

    const recordsQuery = await db.query(
      `SELECT COUNT(*) as total FROM medical_records`
    );
    const totalAppointments = parseInt(recordsQuery.rows[0].total);

    return success({
      totalPatients,
      newToday,
      totalAppointments,
    });
  } catch (err) {
    console.error("Get receptionist stats error:", err);
    return error("Failed to get statistics", 500, err.message);
  }
});

// Nurse Stats
const getNurseStats = withAuth(async (event) => {
  try {
    const user = event.user;
    if (user.role !== "nurse") {
      return error("Unauthorized", 403);
    }

    const patientsQuery = await db.query(
      `SELECT COUNT(*) as total FROM patients`
    );
    const totalPatients = parseInt(patientsQuery.rows[0].total);

    const vitalsQuery = await db.query(
      `SELECT COUNT(*) as total FROM vital_signs`
    );
    const totalVitals = parseInt(vitalsQuery.rows[0].total);

    const todayVitalsQuery = await db.query(
      `SELECT COUNT(*) as total FROM vital_signs WHERE DATE(measured_at) = CURRENT_DATE`
    );
    const todayVitals = parseInt(todayVitalsQuery.rows[0].total);

    return success({
      totalPatients,
      totalVitals,
      todayVitals,
    });
  } catch (err) {
    console.error("Get nurse stats error:", err);
    return error("Failed to get statistics", 500, err.message);
  }
});

module.exports = {
  getOverviewStats,
  getDoctorStats,
  getReceptionistStats,
  getNurseStats,
};
