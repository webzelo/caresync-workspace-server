import PDFDocument from "pdfkit";
import { Types } from "mongoose";
import { AppointmentModel, DepartmentModel, DoctorProfileModel, PaymentModel } from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";

type PdfRows = Array<[string, string]>;

function safeAscii(value: unknown): string {
  if (value === null || value === undefined) return "-";
  return String(value)
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "-";
}

function formatAmount(amount: number, currency: string): string {
  return `${currency} ${Number(amount).toFixed(2)}`;
}

function formatDate(value?: Date | string): string {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function renderInvoicePdf(data: {
  appointmentRef: string;
  patientName: string;
  patientEmail: string;
  patientPhone?: string;
  doctorName: string;
  licenseNumber: string;
  departmentName: string;
  date: string;
  startTime: string;
  endTime: string;
  mode: string;
  status: string;
  consultationFee: number;
  totalPaid: number;
  currency: string;
  transactionId: string;
  gateway: string;
  paidAt?: Date;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, compress: false });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const primary = "#0F766E";
    const muted = "#64748B";
    const border = "#E2E8F0";

    doc.fillColor(primary).font("Helvetica-Bold").fontSize(20).text("CareSync");
    doc.fillColor(muted).font("Helvetica").fontSize(10).text("Consultation Invoice", { continued: true });
    doc.text(`  |  ${safeAscii(data.appointmentRef)}`, { align: "right" });
    doc.moveDown(0.5);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor(border).stroke();
    doc.moveDown(1);

    function section(title: string, rows: PdfRows) {
      doc.fillColor(primary).font("Helvetica-Bold").fontSize(12).text(title);
      doc.moveDown(0.4);
      for (const [label, value] of rows) {
        const y = doc.y;
        doc.fillColor(muted).font("Helvetica").fontSize(10).text(safeAscii(label), 48, y, { width: 180 });
        doc.fillColor("#0F172A").font("Helvetica").fontSize(10).text(safeAscii(value), 228, y, { width: 319 });
        doc.y = Math.max(doc.y, y + 16);
      }
      doc.moveDown(0.8);
    }

    section("Patient information", [
      ["Name", data.patientName],
      ["Email", data.patientEmail],
      ["Phone", data.patientPhone ?? "-"],
    ]);

    section("Appointment details", [
      ["Reference", data.appointmentRef],
      ["Specialist", data.doctorName],
      ["Registration / License No.", data.licenseNumber],
      ["Department", data.departmentName],
      ["Date", data.date],
      ["Time", `${data.startTime} - ${data.endTime}`],
      ["Consultation mode", data.mode.replaceAll("_", " ")],
      ["Appointment status", data.status.replaceAll("_", " ")],
    ]);

    const feeRows: PdfRows = [
      ["Consultation fee", formatAmount(data.consultationFee, data.currency)],
      ["Service / convenience fee", formatAmount(0, data.currency)],
      ["Total paid", formatAmount(data.totalPaid, data.currency)],
    ];
    doc.fillColor(primary).font("Helvetica-Bold").fontSize(12).text("Fee breakdown");
    doc.moveDown(0.4);
    for (const [label, value] of feeRows) {
      const y = doc.y;
      doc.fillColor(muted).font("Helvetica").fontSize(10).text(label, 48, y, { width: 260 });
      doc.fillColor("#0F172A").font("Helvetica-Bold").fontSize(10).text(value, 310, y, { width: 237, align: "right" });
      doc.y = Math.max(doc.y, y + 16);
    }
    doc.moveDown(0.8);

    section("Payment confirmation", [
      ["Payment status", "PAID - Server-verified"],
      ["Transaction ID", data.transactionId],
      ["Gateway", data.gateway],
      ["Paid at", formatDate(data.paidAt)],
    ]);

    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor(border).stroke();
    doc.moveDown(0.6);
    doc.fillColor(muted).font("Helvetica").fontSize(9).text(
      "This invoice reflects verified CareSync booking and payment records. For support, contact CareSync support.",
    );

    doc.end();
  });
}

export async function generateAppointmentInvoice(patientId: string, appointmentId: string) {
  if (!Types.ObjectId.isValid(appointmentId)) {
    throw new AppError(400, "Invalid appointment ID");
  }

  const appointment = await AppointmentModel.findOne({
    _id: new Types.ObjectId(appointmentId),
    patientId,
  }).lean();
  if (!appointment) {
    throw new AppError(404, "Appointment not found");
  }
  if (appointment.paymentStatus !== "PAID") {
    throw new AppError(409, "Invoice is available only after payment is confirmed");
  }

  const payment = await PaymentModel.findOne({
    appointmentId: appointment._id,
    patientId,
    status: "PAID",
  })
    .sort({ paidAt: -1, createdAt: -1 })
    .lean();
  if (!payment) {
    throw new AppError(409, "Verified payment record not found for this appointment");
  }

  const [doctor, department] = await Promise.all([
    DoctorProfileModel.findById(appointment.doctorId)
      .select("name licenseNumber clinicName qualifications")
      .lean(),
    DepartmentModel.findById(appointment.departmentId).select("name").lean(),
  ]);

  const buffer = await renderInvoicePdf({
    appointmentRef: appointment.appointmentRef,
    patientName: appointment.patientName,
    patientEmail: appointment.patientEmail,
    patientPhone: appointment.patientPhone,
    doctorName: doctor?.name ?? "CareSync Specialist",
    licenseNumber: doctor?.licenseNumber ?? "Not on record",
    departmentName: department?.name ?? "Specialist Care",
    date: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    mode: appointment.mode,
    status: appointment.status,
    consultationFee: appointment.consultationFee,
    totalPaid: payment.amount,
    currency: payment.currency,
    transactionId: payment.transactionId,
    gateway: payment.gateway,
    paidAt: payment.paidAt,
  });

  return {
    buffer,
    filename: `CareSync-Invoice-${safeAscii(appointment.appointmentRef).replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`,
  };
}
