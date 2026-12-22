import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AppointmentModel,
  ClinicModel,
  ConsultationNoteModel,
  DepartmentModel,
  DoctorProfileModel,
  PaymentModel,
  PrescriptionModel,
  ReviewModel,
  SlotModel,
  SupportTicketModel,
  WishlistModel,
} from "../models/index.js";
import { connectApplicationDatabase, disconnectApplicationDatabase } from "../database/connection.js";
import { dateOnlyAfterDays, toUtcDateTime } from "../utils/date-time.js";
import type { ConsultationMode } from "../constants/enums.js";

function assertDefined<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) {
    throw new Error(message);
  }

  return value;
}

const departmentSeeds = [
  {
    name: "Cardiology",
    slug: "cardiology",
    description: "Heart and cardiovascular care, including diagnostics and follow-up.",
    icon: "HeartPulse",
  },
  {
    name: "Dermatology",
    slug: "dermatology",
    description: "Skin, hair, and nail conditions with clinical and cosmetic care.",
    icon: "Sparkles",
  },
  {
    name: "Neurology",
    slug: "neurology",
    description: "Diagnosis and treatment of brain, spine, and nerve conditions.",
    icon: "Brain",
  },
  {
    name: "Pediatrics",
    slug: "pediatrics",
    description: "Medical care for infants, children, and adolescents.",
    icon: "Baby",
  },
  {
    name: "Orthopedics",
    slug: "orthopedics",
    description: "Bone, joint, muscle, and sports injury care.",
    icon: "Bone",
  },
  {
    name: "General Medicine",
    slug: "general-medicine",
    description: "Primary care, preventive checks, and common illness management.",
    icon: "Stethoscope",
  },
];

const clinicSeeds = [
  {
    name: "CareSync Central Clinic",
    slug: "caresync-central-clinic",
    description: "Multi-specialty outpatient clinic in central Dhaka.",
    address: {
      line1: "45 Health Avenue",
      area: "Dhanmondi",
      city: "Dhaka",
      postalCode: "1209",
      country: "Bangladesh",
    },
    phone: "+880 2 4100 2200",
    email: "central@caresync.example",
    websiteUrl: "https://caresync.example/clinics/central",
    departmentSlugs: ["cardiology", "general-medicine", "dermatology"],
  },
  {
    name: "Northside Specialist Center",
    slug: "northside-specialist-center",
    description: "Specialist consultation and diagnostic center in Uttara.",
    address: {
      line1: "12 Sector 7 Road",
      area: "Uttara",
      city: "Dhaka",
      postalCode: "1230",
      country: "Bangladesh",
    },
    phone: "+880 2 4100 2211",
    email: "northside@caresync.example",
    websiteUrl: "https://caresync.example/clinics/northside",
    departmentSlugs: ["neurology", "orthopedics", "pediatrics"],
  },
];

const doctorSeeds = [
  {
    userId: "seed-user-doctor-ayesha",
    name: "Dr. Ayesha Rahman",
    email: "ayesha.rahman@caresync.example",
    phone: "+880 1710 100101",
    departmentSlug: "cardiology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Hypertension", "Arrhythmia", "Preventive cardiology"],
    qualifications: ["MBBS", "FCPS (Cardiology)"],
    licenseNumber: "BMDC-DHA-10021",
    location: "Dhaka",
    consultationFee: 900,
    consultationModes: ["IN_PERSON", "ONLINE"] as ConsultationMode[],
    experienceYears: 12,
    bio: "Consultant cardiologist focused on preventive heart care and long-term cardiovascular management.",
  },
  {
    userId: "seed-user-doctor-imran",
    name: "Dr. Imran Hossain",
    email: "imran.hossain@caresync.example",
    phone: "+880 1710 100102",
    departmentSlug: "neurology",
    clinicSlug: "northside-specialist-center",
    specialties: ["Migraine", "Epilepsy", "Stroke recovery"],
    qualifications: ["MBBS", "MD (Neurology)"],
    licenseNumber: "BMDC-DHA-10022",
    location: "Dhaka",
    consultationFee: 1100,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 15,
    bio: "Neurologist providing evidence-based care for headache, seizure, and neurovascular conditions.",
  },
  {
    userId: "seed-user-doctor-nadia",
    name: "Dr. Nadia Chowdhury",
    email: "nadia.chowdhury@caresync.example",
    phone: "+880 1710 100103",
    departmentSlug: "pediatrics",
    clinicSlug: "northside-specialist-center",
    specialties: ["Child growth", "Vaccination", "Allergy"],
    qualifications: ["MBBS", "DCH", "FCPS (Pediatrics)"],
    licenseNumber: "BMDC-DHA-10023",
    location: "Dhaka",
    consultationFee: 700,
    consultationModes: ["IN_PERSON", "ONLINE"] as ConsultationMode[],
    experienceYears: 9,
    bio: "Pediatrician supporting families with routine checks, vaccinations, and childhood illness care.",
  },
  {
    userId: "seed-user-doctor-rakib",
    name: "Dr. Rakibul Hasan",
    email: "rakibul.hasan@caresync.example",
    phone: "+880 1710 100104",
    departmentSlug: "orthopedics",
    clinicSlug: "northside-specialist-center",
    specialties: ["Knee pain", "Sports injury", "Fracture care"],
    qualifications: ["MBBS", "MS (Orthopedics)"],
    licenseNumber: "BMDC-DHA-10024",
    location: "Dhaka",
    consultationFee: 850,
    consultationModes: ["IN_PERSON"] as ConsultationMode[],
    experienceYears: 11,
    bio: "Orthopedic surgeon treating joint pain, sports injuries, and post-fracture recovery.",
  },
  {
    userId: "seed-user-doctor-sabina",
    name: "Dr. Sabina Yeasmin",
    email: "sabina.yeasmin@caresync.example",
    phone: "+880 1710 100105",
    departmentSlug: "dermatology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Acne", "Eczema", "Skin allergy"],
    qualifications: ["MBBS", "DDVL"],
    licenseNumber: "BMDC-CTG-10025",
    location: "Chattogram",
    consultationFee: 650,
    consultationModes: ["ONLINE", "IN_PERSON"] as ConsultationMode[],
    experienceYears: 8,
    bio: "Dermatologist treating inflammatory skin conditions with practical long-term care plans.",
  },
  {
    userId: "seed-user-doctor-tanmay",
    name: "Dr. Tanmay Barua",
    email: "tanmay.barua@caresync.example",
    phone: "+880 1710 100106",
    departmentSlug: "general-medicine",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Fever", "Diabetes", "Preventive health"],
    qualifications: ["MBBS", "FCPS (General Medicine)"],
    licenseNumber: "BMDC-DHA-10026",
    location: "Dhaka",
    consultationFee: 500,
    consultationModes: ["ONLINE", "IN_PERSON"] as ConsultationMode[],
    experienceYears: 7,
    bio: "General physician supporting acute illness review, chronic disease follow-up, and prevention.",
  },
  {
    userId: "seed-user-doctor-farhana",
    name: "Dr. Farhana Akter",
    email: "farhana.akter@caresync.example",
    phone: "+880 1710 100107",
    departmentSlug: "cardiology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Heart failure", "ECG review", "Blood pressure"],
    qualifications: ["MBBS", "MD (Cardiology)"],
    licenseNumber: "BMDC-SYL-10027",
    location: "Sylhet",
    consultationFee: 1000,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 14,
    bio: "Cardiologist offering remote consultation for blood pressure, heart failure, and diagnostic review.",
  },
  {
    userId: "seed-user-doctor-mahmud",
    name: "Dr. Mahmudul Kabir",
    email: "mahmudul.kabir@caresync.example",
    phone: "+880 1710 100108",
    departmentSlug: "neurology",
    clinicSlug: "northside-specialist-center",
    specialties: ["Neuropathy", "Vertigo", "Parkinson care"],
    qualifications: ["MBBS", "MD (Neurology)"],
    licenseNumber: "BMDC-CTG-10028",
    location: "Chattogram",
    consultationFee: 1200,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 18,
    bio: "Neurologist focused on nerve disorders, balance problems, and progressive neurological conditions.",
  },
  {
    userId: "seed-user-doctor-jarin",
    name: "Dr. Jarin Tasnim",
    email: "jarin.tasnim@caresync.example",
    phone: "+880 1710 100109",
    departmentSlug: "pediatrics",
    clinicSlug: "northside-specialist-center",
    specialties: ["Neonatal care", "Nutrition", "Childhood fever"],
    qualifications: ["MBBS", "FCPS (Pediatrics)"],
    licenseNumber: "BMDC-RAJ-10029",
    location: "Rajshahi",
    consultationFee: 750,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 10,
    bio: "Pediatrician helping families with newborn care, nutrition, and common childhood illnesses.",
  },
  {
    userId: "seed-user-doctor-ashraf",
    name: "Dr. Ashrafuzzaman",
    email: "ashrafuzzaman@caresync.example",
    phone: "+880 1710 100110",
    departmentSlug: "orthopedics",
    clinicSlug: "northside-specialist-center",
    specialties: ["Shoulder pain", "Back pain", "Rehabilitation"],
    qualifications: ["MBBS", "MS (Orthopedics)"],
    licenseNumber: "BMDC-KHU-10030",
    location: "Khulna",
    consultationFee: 950,
    consultationModes: ["IN_PERSON", "ONLINE"] as ConsultationMode[],
    experienceYears: 16,
    bio: "Orthopedic specialist managing musculoskeletal pain and guiding recovery after injury or surgery.",
  },
  {
    userId: "seed-user-doctor-nusrat",
    name: "Dr. Nusrat Jahan",
    email: "nusrat.jahan@caresync.example",
    phone: "+880 1710 100111",
    departmentSlug: "dermatology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Psoriasis", "Hair loss", "Cosmetic dermatology"],
    qualifications: ["MBBS", "MD (Dermatology)"],
    licenseNumber: "BMDC-DHA-10031",
    location: "Dhaka",
    consultationFee: 800,
    consultationModes: ["IN_PERSON", "ONLINE"] as ConsultationMode[],
    experienceYears: 13,
    bio: "Dermatologist providing evidence-based treatment for chronic skin, hair, and nail conditions.",
  },
  {
    userId: "seed-user-doctor-iftekhar",
    name: "Dr. Iftekhar Ahmed",
    email: "iftekhar.ahmed@caresync.example",
    phone: "+880 1710 100112",
    departmentSlug: "general-medicine",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Respiratory illness", "Hygiene", "Health checks"],
    qualifications: ["MBBS", "FCPS (General Medicine)"],
    licenseNumber: "BMDC-BAR-10032",
    location: "Barishal",
    consultationFee: 550,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 6,
    bio: "Primary care doctor offering practical guidance for common infections and routine health checks.",
  },
  {
    userId: "seed-user-doctor-moushumi",
    name: "Dr. Moushumi Roy",
    email: "moushumi.roy@caresync.example",
    phone: "+880 1710 100113",
    departmentSlug: "cardiology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Palpitations", "Lipid care", "Women's heart health"],
    qualifications: ["MBBS", "FCPS (Cardiology)"],
    licenseNumber: "BMDC-DHA-10033",
    location: "Dhaka",
    consultationFee: 1150,
    consultationModes: ["IN_PERSON", "ONLINE"] as ConsultationMode[],
    experienceYears: 17,
    bio: "Cardiologist with a focus on arrhythmia assessment and preventive heart care for women.",
  },
  {
    userId: "seed-user-doctor-zahid",
    name: "Dr. Zahid Hasan",
    email: "zahid.hasan@caresync.example",
    phone: "+880 1710 100114",
    departmentSlug: "neurology",
    clinicSlug: "northside-specialist-center",
    specialties: ["Headache", "Sleep disorders", "Stroke prevention"],
    qualifications: ["MBBS", "MD (Neurology)"],
    licenseNumber: "BMDC-SYL-10034",
    location: "Sylhet",
    consultationFee: 1050,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 12,
    bio: "Neurologist supporting headache management, sleep evaluation, and stroke-risk reduction.",
  },
  {
    userId: "seed-user-doctor-rehana",
    name: "Dr. Rehana Sultana",
    email: "rehana.sultana@caresync.example",
    phone: "+880 1710 100115",
    departmentSlug: "dermatology",
    clinicSlug: "caresync-central-clinic",
    specialties: ["Fungal infection", "Vitiligo", "Sensitive skin"],
    qualifications: ["MBBS", "DDVL"],
    licenseNumber: "BMDC-RAN-10035",
    location: "Rangpur",
    consultationFee: 600,
    consultationModes: ["ONLINE"] as ConsultationMode[],
    experienceYears: 9,
    bio: "Dermatologist providing accessible follow-up for persistent skin and nail conditions.",
  },
];

interface SlotSeed {
  offsetDays: number;
  startTime: string;
  endTime: string;
  mode: ConsultationMode;
}

const slotSeeds: SlotSeed[] = [
  { offsetDays: 1, startTime: "09:00", endTime: "10:00", mode: "IN_PERSON" },
  { offsetDays: 1, startTime: "10:00", endTime: "11:00", mode: "ONLINE" },
  { offsetDays: 2, startTime: "14:00", endTime: "15:00", mode: "IN_PERSON" },
  { offsetDays: 3, startTime: "11:00", endTime: "12:00", mode: "ONLINE" },
];

async function seedDepartments(): Promise<void> {
  await Promise.all(
    departmentSeeds.map(async (department) => {
      await DepartmentModel.findOneAndUpdate(
        { slug: department.slug },
        {
          $set: {
            name: department.name,
            description: department.description,
            icon: department.icon,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();
    }),
  );
}

async function seedClinics(): Promise<void> {
  await Promise.all(
    clinicSeeds.map(async (clinic) => {
      const departmentIds = await DepartmentModel.find({ slug: { $in: clinic.departmentSlugs } })
        .select("_id")
        .exec();

      await ClinicModel.findOneAndUpdate(
        { slug: clinic.slug },
        {
          $set: {
            name: clinic.name,
            description: clinic.description,
            address: clinic.address,
            phone: clinic.phone,
            email: clinic.email,
            websiteUrl: clinic.websiteUrl,
            departmentIds: departmentIds.map((department) => department._id),
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();
    }),
  );
}

async function seedDoctors(): Promise<void> {
  await Promise.all(
    doctorSeeds.map(async (doctor) => {
      const department = assertDefined(
        await DepartmentModel.findOne({ slug: doctor.departmentSlug }).exec(),
        `Department not found: ${doctor.departmentSlug}`,
      );
      const clinic = assertDefined(
        await ClinicModel.findOne({ slug: doctor.clinicSlug }).exec(),
        `Clinic not found: ${doctor.clinicSlug}`,
      );

      await DoctorProfileModel.findOneAndUpdate(
        { userId: doctor.userId },
        {
          $set: {
            name: doctor.name,
            email: doctor.email,
            phone: doctor.phone,
            profileImageUrl: `https://iili.io/caresync-${doctor.userId}.jpg`,
            bio: doctor.bio,
            departmentId: department._id,
            clinicId: clinic._id,
            specialties: doctor.specialties,
            qualifications: doctor.qualifications,
            licenseNumber: doctor.licenseNumber,
            licenseDocumentUrl: `https://iili.io/caresync-license-${doctor.licenseNumber}.jpg`,
            clinicName: clinic.name,
            clinicAddress: `${clinic.address.line1}, ${clinic.address.city}`,
            location: doctor.location,
            consultationFee: doctor.consultationFee,
            consultationModes: doctor.consultationModes,
            experienceYears: doctor.experienceYears,
            verificationStatus: "APPROVED",
            isVerifiedBadge: true,
            verificationNote: "Verified using submitted license document",
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();
    }),
  );
}

async function seedSlots(): Promise<void> {
  for (const doctorSeed of doctorSeeds) {
    const doctor = assertDefined(
      await DoctorProfileModel.findOne({ userId: doctorSeed.userId }).exec(),
      `Doctor profile not found: ${doctorSeed.userId}`,
    );

    for (const slotSeed of slotSeeds) {
      const date = dateOnlyAfterDays(slotSeed.offsetDays);
      const startAt = toUtcDateTime(date, slotSeed.startTime);
      const endAt = toUtcDateTime(date, slotSeed.endTime);

      await SlotModel.findOneAndUpdate(
        { doctorId: doctor._id, startAt },
        {
          $setOnInsert: {
            doctorId: doctor._id,
            doctorUserId: doctorSeed.userId,
            date,
            startTime: slotSeed.startTime,
            endTime: slotSeed.endTime,
            startAt,
            endAt,
            consultationFee: doctorSeed.consultationFee,
            mode: slotSeed.mode,
            status: "AVAILABLE",
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
      ).exec();
    }
  }
}

interface AppointmentSeed {
  reference: string;
  doctorUserId: string;
  offsetDays: number;
  startTime: string;
  patientId: string;
  patientName: string;
  patientEmail: string;
  symptoms: string;
  medicalHistoryNote: string;
  status: "PENDING_PAYMENT" | "CONFIRMED" | "COMPLETED";
  paymentStatus: "UNPAID" | "PAID";
  transactionId: string;
}

const appointmentSeeds: AppointmentSeed[] = [
  {
    reference: "CS-DEMO-1001",
    doctorUserId: "seed-user-doctor-ayesha",
    offsetDays: 1,
    startTime: "09:00",
    patientId: "seed-user-patient-karim",
    patientName: "Karim Ahmed",
    patientEmail: "karim.ahmed@caresync.example",
    symptoms: "Intermittent chest tightness and elevated blood pressure readings.",
    medicalHistoryNote: "No prior cardiac procedures. Family history of hypertension.",
    status: "COMPLETED",
    paymentStatus: "PAID",
    transactionId: "SSL-DEMO-1001",
  },
  {
    reference: "CS-DEMO-1002",
    doctorUserId: "seed-user-doctor-imran",
    offsetDays: 1,
    startTime: "09:00",
    patientId: "seed-user-patient-mira",
    patientName: "Mira Begum",
    patientEmail: "mira.begum@caresync.example",
    symptoms: "Recurring migraine with light sensitivity for the past two weeks.",
    medicalHistoryNote: "Occasional migraine since adolescence.",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    transactionId: "SSL-DEMO-1002",
  },
  {
    reference: "CS-DEMO-1003",
    doctorUserId: "seed-user-doctor-nadia",
    offsetDays: 1,
    startTime: "09:00",
    patientId: "seed-user-patient-tanvir",
    patientName: "Tanvir Islam",
    patientEmail: "tanvir.islam@caresync.example",
    symptoms: "Routine growth review and vaccination update for a 6-year-old.",
    medicalHistoryNote: "Vaccinations up to date except seasonal influenza.",
    status: "PENDING_PAYMENT",
    paymentStatus: "UNPAID",
    transactionId: "SSL-DEMO-1003",
  },
];

async function seedAppointmentsAndPayments(): Promise<void> {
  for (const seed of appointmentSeeds) {
    const doctor = assertDefined(
      await DoctorProfileModel.findOne({ userId: seed.doctorUserId }).exec(),
      `Doctor profile not found: ${seed.doctorUserId}`,
    );
    const date = dateOnlyAfterDays(seed.offsetDays);
    const startAt = toUtcDateTime(date, seed.startTime);
    const slot = assertDefined(
      await SlotModel.findOne({ doctorId: doctor._id, startAt }).exec(),
      `Slot not found for ${seed.doctorUserId} at ${date} ${seed.startTime}`,
    );

    const appointment = assertDefined(
      await AppointmentModel.findOneAndUpdate(
        { appointmentRef: seed.reference },
        {
          $set: {
            appointmentRef: seed.reference,
            patientId: seed.patientId,
            patientName: seed.patientName,
            patientEmail: seed.patientEmail,
            doctorId: doctor._id,
            doctorUserId: seed.doctorUserId,
            slotId: slot._id,
            departmentId: doctor.departmentId,
            date,
            startTime: seed.startTime,
            endTime: slot.endTime,
            mode: slot.mode,
            consultationFee: slot.consultationFee,
            status: seed.status,
            paymentStatus: seed.paymentStatus,
            symptoms: seed.symptoms,
            medicalHistoryNote: seed.medicalHistoryNote,
            attendanceStatus: seed.status === "COMPLETED" ? "PRESENT" : "NOT_MARKED",
            confirmedAt: seed.status === "PENDING_PAYMENT" ? undefined : new Date(),
            completedAt: seed.status === "COMPLETED" ? new Date() : undefined,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec(),
      `Failed to upsert appointment: ${seed.reference}`,
    );

    await SlotModel.updateOne(
      { _id: slot._id },
      {
        $set: {
          status: seed.status === "PENDING_PAYMENT" ? "RESERVED" : "BOOKED",
          appointmentId: appointment._id,
        },
      },
    ).exec();

    await PaymentModel.findOneAndUpdate(
      { transactionId: seed.transactionId },
      {
        $set: {
          transactionId: seed.transactionId,
          appointmentId: appointment._id,
          patientId: seed.patientId,
          doctorId: doctor._id,
          amount: slot.consultationFee,
          currency: "BDT",
          status: seed.paymentStatus === "PAID" ? "PAID" : "INITIATED",
          gateway: "SSLCOMMERZ",
          gatewaySessionKey: `demo-session-${seed.transactionId}`,
          gatewayResponse: {
            demo: true,
            tran_id: seed.transactionId,
            amount: slot.consultationFee,
            currency: "BDT",
          },
          paidAt: seed.paymentStatus === "PAID" ? new Date() : undefined,
          idempotencyProcessedAt: seed.paymentStatus === "PAID" ? new Date() : undefined,
        },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    ).exec();

    if (seed.status === "COMPLETED") {
      await PrescriptionModel.findOneAndUpdate(
        { appointmentId: appointment._id },
        {
          $set: {
            appointmentId: appointment._id,
            doctorId: doctor._id,
            patientId: seed.patientId,
            diagnosis: "Essential hypertension with controlled symptoms",
            medications: [
              {
                name: "Amlodipine",
                dosage: "5 mg once daily",
                duration: "30 days",
                instruction: "Take in the morning with water.",
              },
              {
                name: "Atorvastatin",
                dosage: "10 mg once daily",
                duration: "30 days",
                instruction: "Take after dinner.",
              },
            ],
            advice: "Monitor blood pressure twice daily and follow up after 30 days.",
            followUpDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            issuedAt: new Date(),
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();

      await ConsultationNoteModel.findOneAndUpdate(
        { appointmentId: appointment._id },
        {
          $set: {
            appointmentId: appointment._id,
            doctorId: doctor._id,
            patientId: seed.patientId,
            note: "Blood pressure stable during consultation. Discussed diet, exercise, and medication adherence.",
            attachmentUrl: "https://iili.io/caresync-consultation-cs-demo-1001.pdf",
            attachmentName: "Consultation-summary-CS-DEMO-1001.pdf",
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();

      await ReviewModel.findOneAndUpdate(
        { appointmentId: appointment._id },
        {
          $set: {
            appointmentId: appointment._id,
            doctorId: doctor._id,
            patientId: seed.patientId,
            rating: 5,
            comment: "Clear explanation and careful follow-up guidance.",
            isVisible: true,
          },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();

      await DoctorProfileModel.updateOne(
        { _id: doctor._id },
        { $set: { ratingAverage: 5, ratingCount: 1 } },
      ).exec();
    }
  }
}

async function seedSupportAndWishlist(): Promise<void> {
  await Promise.all(
    [
      {
        name: "Karim Ahmed",
        email: "karim.ahmed@caresync.example",
        subject: "Payment receipt request",
        message: "Please send a copy of the receipt for my completed cardiology consultation.",
        status: "OPEN" as const,
      },
      {
        name: "Mira Begum",
        email: "mira.begum@caresync.example",
        subject: "Reschedule online consultation",
        message: "I would like to move my neurology appointment to a later evening slot.",
        status: "IN_REVIEW" as const,
      },
    ].map(async (ticket) => {
      await SupportTicketModel.findOneAndUpdate(
        { subject: ticket.subject, email: ticket.email },
        { $set: ticket },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();
    }),
  );

  const patientId = "seed-user-patient-karim";
  const doctor = assertDefined(
    await DoctorProfileModel.findOne({ userId: "seed-user-doctor-ayesha" }).exec(),
    "Doctor profile not found for wishlist seed",
  );

  await WishlistModel.findOneAndUpdate(
    { patientId, doctorId: doctor._id },
    { $set: { patientId, doctorId: doctor._id } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).exec();
}

export interface SeedSummary {
  departments: number;
  clinics: number;
  doctors: number;
  slots: number;
  appointments: number;
  payments: number;
  prescriptions: number;
  consultationNotes: number;
  reviews: number;
  supportTickets: number;
  wishlists: number;
}

export async function seedDatabase(): Promise<SeedSummary> {
  await connectApplicationDatabase();

  await seedDepartments();
  await seedClinics();
  await seedDoctors();
  await seedSlots();
  await seedAppointmentsAndPayments();
  await seedSupportAndWishlist();

  return {
    departments: await DepartmentModel.countDocuments().exec(),
    clinics: await ClinicModel.countDocuments().exec(),
    doctors: await DoctorProfileModel.countDocuments().exec(),
    slots: await SlotModel.countDocuments().exec(),
    appointments: await AppointmentModel.countDocuments().exec(),
    payments: await PaymentModel.countDocuments().exec(),
    prescriptions: await PrescriptionModel.countDocuments().exec(),
    consultationNotes: await ConsultationNoteModel.countDocuments().exec(),
    reviews: await ReviewModel.countDocuments().exec(),
    supportTickets: await SupportTicketModel.countDocuments().exec(),
    wishlists: await WishlistModel.countDocuments().exec(),
  };
}

const invokedPath = process.argv[1];
const isCliInvocation = invokedPath
  ? resolve(invokedPath) === fileURLToPath(import.meta.url)
  : false;

if (isCliInvocation) {
  void seedDatabase()
    .then((summary) => {
      console.log(
        JSON.stringify(
          { message: "CareSync development seed completed", ...summary },
          null,
          2,
        ),
      );
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : "Seed failed");
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectApplicationDatabase();
    });
}
