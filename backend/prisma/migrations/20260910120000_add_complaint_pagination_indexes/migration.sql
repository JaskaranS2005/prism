-- CreateIndex
CREATE INDEX "Complaint_createdById_createdAt_idx" ON "public"."Complaint"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "Complaint_departmentId_createdAt_idx" ON "public"."Complaint"("departmentId", "createdAt");

-- CreateIndex
CREATE INDEX "ComplaintStatusHistory_complaintId_createdAt_idx" ON "public"."ComplaintStatusHistory"("complaintId", "createdAt");
