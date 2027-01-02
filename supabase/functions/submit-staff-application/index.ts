import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", ...corsHeaders },
});
const htmlEscapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => htmlEscapes[char] || char);
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Application service is not configured" }, 500);

  const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (declaredLength > 35 * 1024 * 1024) return json({ error: "Total upload size exceeds 35 MB" }, 413);

  // Enforce the actual body size while streaming; do not buffer an unbounded request.
  const bodyReader = req.body?.getReader();
  if (!bodyReader) return json({ error: "The application upload could not be read." }, 400);
  const bodyChunks: Uint8Array[] = [];
  let bodyBytes = 0;
  try {
    while (true) {
      const { done, value } = await bodyReader.read();
      if (done) break;
      bodyBytes += value.byteLength;
      if (bodyBytes > 35 * 1024 * 1024) {
        await bodyReader.cancel();
        return json({ error: "Total upload size exceeds 35 MB" }, 413);
      }
      bodyChunks.push(value);
    }
  } catch {
    await bodyReader.cancel().catch(() => undefined);
    return json({ error: "The application upload could not be read." }, 400);
  }
  const rawBody = new Uint8Array(bodyBytes);
  let bodyOffset = 0;
  for (const chunk of bodyChunks) {
    rawBody.set(chunk, bodyOffset);
    bodyOffset += chunk.byteLength;
  }

  let form: FormData;
  try {
    form = await new Request(req.url, { method: "POST", headers: { "content-type": req.headers.get("content-type") || "" }, body: rawBody }).formData();
  } catch {
    return json({ error: "Submit the application using the staff application form" }, 400);
  }

  if (String(form.get("website") || "").trim()) return json({ error: "Unable to process this application." }, 400);

  const firstName = String(form.get("first_name") || "").trim();
  const middleName = String(form.get("middle_name") || "").trim();
  const lastName = String(form.get("last_name") || "").trim();
  const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
  const email = String(form.get("email") || "").trim().toLowerCase();
  const phone = String(form.get("phone") || "").trim();
  const position = String(form.get("position_applied") || "").trim();
  const employmentPreference = String(form.get("employment_preference") || "").trim();
  const emergencyName = String(form.get("emergency_contact_name") || "").trim();
  const emergencyPhone = String(form.get("emergency_contact_phone") || "").trim();
  const availabilityDate = String(form.get("availability_date") || "").trim();
  const declaration = form.get("declaration") === "true";

  const emergencyRelationship = String(form.get("emergency_contact_relationship") || "").trim();
  const emergencyAddress = String(form.get("emergency_contact_address") || "").trim();
  if (firstName.length < 2 || lastName.length < 2 || !validEmail(email) || email.length > 255 || phone.length < 7 || position.length < 2 ||
      firstName.length > 80 || middleName.length > 80 || lastName.length > 80 || fullName.length > 250 ||
      phone.length > 30 || position.length > 150 ||
      !["full_time", "part_time", "contract", "internship"].includes(employmentPreference) ||
      emergencyName.length < 2 || emergencyName.length > 100 || emergencyPhone.length < 7 || emergencyPhone.length > 30 ||
      emergencyRelationship.length > 80 || emergencyAddress.length > 250 || !declaration) {
    return json({ error: "Complete the required personal, position, emergency-contact and declaration fields using the stated field limits." }, 400);
  }

  const parsedAvailabilityDate = availabilityDate ? new Date(availabilityDate + "T00:00:00Z") : null;
  if (availabilityDate && (!/^\d{4}-\d{2}-\d{2}$/.test(availabilityDate) || !parsedAvailabilityDate || Number.isNaN(parsedAvailabilityDate.getTime()) || parsedAvailabilityDate.toISOString().slice(0,10) !== availabilityDate)) {
    return json({ error: "Enter a valid availability date." }, 400);
  }

  const jsonLimits: Record<string, number> = {
    education: 24_000, work_history: 32_000, referees: 8_000, interview_readiness: 8_000,
  };
  for (const [key, limit] of Object.entries(jsonLimits)) {
    if (String(form.get(key) || "").length > limit) return json({ error: `The ${key.replaceAll("_", " ")} section is too large.` }, 400);
  }
  const parseJson = (key: string, fallback: unknown) => {
    try { return JSON.parse(String(form.get(key) || "")); } catch { return fallback; }
  };
  const education = parseJson("education", []);
  const workHistory = parseJson("work_history", []);
  const referees = parseJson("referees", []);
  const interviewReadiness = parseJson("interview_readiness", {});
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  if (!Array.isArray(education) || education.length > 12 || education.some((item) => !isRecord(item)) ||
      !Array.isArray(workHistory) || workHistory.length > 20 || workHistory.some((item) => !isRecord(item)) ||
      !Array.isArray(referees) || referees.length !== 2 ||
      referees.some((referee) => !isRecord(referee) ||
        typeof referee.name !== "string" || referee.name.trim().length < 2 || referee.name.length > 120 ||
        typeof referee.phone !== "string" || referee.phone.trim().length < 7 || referee.phone.length > 30 ||
        typeof referee.relationship !== "string" || referee.relationship.trim().length < 2 || referee.relationship.length > 80) ||
      !isRecord(interviewReadiness) || Object.keys(interviewReadiness).length > 30) {
    return json({ error: "Provide valid education and work history and exactly two complete referees." }, 400);
  }

  // HMAC the keys so raw IP addresses and email addresses are never stored.
  // Do not trust caller-controlled X-Forwarded-For for the IP bucket.
  const rateKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(serviceKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const hashRateMaterial = async (material: string) => {
    const digest = await crypto.subtle.sign("HMAC", rateKey, new TextEncoder().encode(material));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  };
  const trustedIp = req.headers.get("cf-connecting-ip")?.trim();
  const rateMaterials = [`email:${email}`];
  if (trustedIp && trustedIp.length <= 80) rateMaterials.push(`ip:${trustedIp}`);
  for (const material of rateMaterials) {
    const { data: allowed, error: rateError } = await supabase.rpc(
      "claim_hr_staff_application_rate_limit", { _ip_hash: await hashRateMaterial(material) },
    );
    if (rateError) {
      console.error("Staff application rate limit failed", rateError.message);
      return json({ error: "Unable to accept applications right now. Please try again later." }, 503);
    }
    if (allowed !== true) return json({ error: "Application limit reached. Please contact Human Resources if you need assistance." }, 429);
  }

  const documentFields = [
    { field: "resume", type: "resume" },
    { field: "certificates", type: "certificate" },
    { field: "identity_document", type: "identity" },
    { field: "other_documents", type: "other" },
  ];
  const uploads: Array<{ file: File; type: string }> = [];
  for (const item of documentFields) {
    for (const value of form.getAll(item.field)) {
      if (value instanceof File && value.size > 0) uploads.push({ file: value, type: item.type });
    }
  }
  const totalSize = uploads.reduce((sum, item) => sum + item.file.size, 0);
  if (uploads.length > 8 || totalSize > 30 * 1024 * 1024 || uploads.some(({ file }) => file.size > 10 * 1024 * 1024)) {
    return json({ error: "Upload up to 8 supporting documents, maximum 10 MB each and 30 MB combined." }, 413);
  }
  const allowedExtensions = new Set(["pdf", "doc", "docx", "jpg", "jpeg", "png"]);
  const allowedMimeTypes = new Set([
    "application/pdf", "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/jpeg", "image/png",
  ]);
  for (const { file } of uploads) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!allowedExtensions.has(ext) || !allowedMimeTypes.has(file.type)) {
      return json({ error: "Supporting documents must be PDF, DOC, DOCX, JPG or PNG files." }, 400);
    }
  }

  const applicationId = crypto.randomUUID();
  const now = new Date().toISOString();
  const applicationData = {
    first_name: firstName, middle_name: middleName, last_name: lastName,
    date_of_birth: String(form.get("date_of_birth") || ""),
    gender: String(form.get("gender") || ""), nationality: String(form.get("nationality") || ""),
    marital_status: String(form.get("marital_status") || ""),
    residential_address: String(form.get("residential_address") || ""),
    state_of_origin: String(form.get("state_of_origin") || ""),
    position_applied: position, employment_preference: employmentPreference,
    availability_date: availabilityDate,
    currently_employed: String(form.get("currently_employed") || ""),
    notice_period: String(form.get("notice_period") || ""),
    emergency_contact: {
      name: emergencyName, relationship: emergencyRelationship,
      phone: emergencyPhone, address: emergencyAddress,
    },
    education, work_history: workHistory, referees, interview_readiness: interviewReadiness,
    applicant_declaration: { accepted: true, accepted_at: now },
  };

  const { error: insertError } = await supabase.from("hr_staff_applications").insert({
    id: applicationId, applicant_name: fullName, email, phone, position_applied: position,
    employment_preference: employmentPreference,
    availability_date: availabilityDate || null,
    application_data: applicationData, status: "pending_review", submitted_at: now,
  });
  if (insertError) { console.error("Staff application insert failed", insertError.message); return json({ error: "Your application could not be saved. Please try again." }, 500); }

  const uploadedPaths: string[] = [];
  try {
    for (let index = 0; index < uploads.length; index++) {
      const { file, type } = uploads[index];
      const ext = file.name.split(".").pop()?.toLowerCase() || "bin";
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
      const path = applicationId + "/" + type + "-" + String(index + 1) + "-" + crypto.randomUUID() + "." + ext;
      const { error: uploadError } = await supabase.storage.from("staff-applications").upload(path, await file.arrayBuffer(), {
        contentType: file.type, upsert: false,
      });
      if (uploadError) throw uploadError;
      uploadedPaths.push(path);
      const { error: docError } = await supabase.from("hr_staff_application_documents").insert({
        application_id: applicationId, document_type: type, storage_path: path,
        original_filename: safeName, mime_type: file.type, size_bytes: file.size,
      });
      if (docError) throw docError;
    }

    const { error: auditError } = await supabase.from("hr_staff_application_audit").insert({
      application_id: applicationId, event_type: "submitted", previous_status: null,
      new_status: "pending_review", actor_user_id: null,
    });
    if (auditError) throw auditError;

    const subject = "We have received your Bridgefort staff application";
    const html = '<div style="font-family:Arial,sans-serif;color:#2b2330;max-width:640px;margin:auto;padding:28px;border:1px solid #eadcf6;border-radius:14px"><h2 style="color:#5b2a86">Bridgefort Homes Development Ltd.</h2><p>Dear ' + escapeHtml(fullName) + ',</p><p>Thank you for submitting your application to join the Bridgefort Group team. Your application has been received and is awaiting review by our Human Resources team.</p><p>We will contact you using the email address or phone number you provided if further information or an interview is required.</p><p style="color:#a47a20;font-weight:bold">Bringing your dreams home.</p><p>Regards,<br/>Human Resources<br/>Bridgefort Homes Development Ltd.</p></div>';
    const text = "Dear " + fullName + ",\n\nThank you for submitting your application to join the Bridgefort Group team. Your application has been received and is awaiting review by Human Resources.\n\nBringing your dreams home.";
    const { error: emailError } = await supabase.from("email_delivery_events").upsert({
      event_key: "hr_staff_application_ack:" + applicationId,
      recipient_email: email, recipient_name: fullName, subject,
      provider: "resend", sender_email: "info@bridgeforthomes.com",
      sender_name: "Bridgefort Human Resources", template_key: "hr_staff_application_ack",
      source_function: "submit-staff-application", source_reference: applicationId,
      status: "queued", attempt_count: 0, retryable: true,
      payload: { from: "Bridgefort Human Resources <info@bridgeforthomes.com>", to: [email], subject, html, text },
      metadata: { application_id: applicationId }, queued_at: now, updated_at: now,
    }, { onConflict: "event_key" });
    if (emailError) console.error("Staff application acknowledgement queue failed", emailError.message);

    return json({ success: true, application_id: applicationId, acknowledgement_queued: !emailError });
  } catch (error) {
    console.error("Staff application document upload failed", error);
    await Promise.all(uploadedPaths.map((path) => supabase.storage.from("staff-applications").remove([path])));
    await supabase.from("hr_staff_application_documents").delete().eq("application_id", applicationId);
    await supabase.from("hr_staff_applications").delete().eq("id", applicationId);
    return json({ error: "Supporting documents could not be saved. Please review your files and submit again." }, 500);
  }
});
