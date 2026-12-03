import * as XLSX from 'xlsx';
import { prisma } from '../config/prisma';
import { TaDaBill, TaDaItem, Prisma } from '@prisma/client';
import { TaDaStatus } from '../types';
import { 
  CreateTaDaBillInput, 
  UpdateTaDaBillInput, 
  TaDaFilterQuery, 
  TaDaListResponse, 
  TaDaBillRecord 
} from '../types';
import { AppError } from '../utils/appError';

export const generateNextTaDaBillNo = async (): Promise<string> => {
  const currentYear = new Date().getFullYear();
  const prefix = `TADA-${currentYear}-`;

  const lastBill = await prisma.taDaBill.findFirst({
    where: { billNo: { startsWith: prefix } },
    orderBy: { billNo: 'desc' },
  });

  if (!lastBill) {
    return `${prefix}0001`;
  }

  const match = lastBill.billNo.match(/(\d+)$/);
  const nextNum = match ? parseInt(match[1], 10) + 1 : 1;
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
};

const normalizeText = (val?: string | null): string =>
  (val || '').trim().toLowerCase().replace(/\s+/g, ' ');

const sanitizeExcelSheetName = (name: string, usedNames: Set<string>): string => {
  // Excel sheet names cannot contain \ / ? * [ ] : and max length is 31
  const cleaned = (name || 'Employee')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Employee';

  let candidate = cleaned.slice(0, 31);
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
};

const formatDateStr = (d: Date | string | null | undefined): string => {
  if (!d) return '';
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d).split('T')[0];
};

const formatTaDaBill = (
  bill: TaDaBill & { items?: TaDaItem[] }
): TaDaBillRecord => ({
  id: bill.id,
  billNo: bill.billNo,
  submissionDate: formatDateStr(bill.submissionDate),
  employeeName: bill.employeeName,
  designation: bill.designation,
  employeeId: bill.employeeId,
  department: bill.department,
  totalAmount: Number(bill.totalAmount),
  status: bill.status as TaDaStatus,
  receivedBy: bill.receivedBy,
  checkedBy: bill.checkedBy,
  approvedBy: bill.approvedBy,
  remarks: bill.remarks,
  createdById: bill.createdById,
  createdAt: bill.createdAt,
  updatedAt: bill.updatedAt,
  items: (bill.items || []).map((it) => ({
    id: it.id,
    taDaBillId: it.taDaBillId,
    sl: it.sl,
    date: it.date ? formatDateStr(it.date) : null,
    particular: it.particular,
    vehicleName: it.vehicleName,
    qty: Number(it.qty),
    unitTaka: Number(it.unitTaka),
    totalTaka: Number(it.totalTaka),
    checkedBy: it.checkedBy,
  })),
});

/**
 * Find an existing TA/DA bill for the same employee.
 * Matches by employeeId (when provided) or case-insensitive normalized employeeName.
 */
const findExistingBillForEmployee = async (
  employeeName: string,
  employeeId?: string | null
): Promise<(TaDaBill & { items: TaDaItem[] }) | null> => {
  const normName = normalizeText(employeeName);
  const normId = normalizeText(employeeId);

  const allBills = await prisma.taDaBill.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      items: {
        orderBy: { sl: 'asc' },
      },
    },
  });

  if (normId) {
    const byId = allBills.find((b) => normalizeText(b.employeeId) === normId);
    if (byId) return byId;
  }

  const byName = allBills.find((b) => normalizeText(b.employeeName) === normName);
  return byName || null;
};

/**
 * Safely consolidate any pre-existing duplicate TA/DA bills for the same employee
 * into one single consolidated record so each employee appears in one row & one Excel sheet.
 */
export const consolidateDuplicateTaDaBills = async (): Promise<void> => {
  const allBills = await prisma.taDaBill.findMany({
    orderBy: [{ createdAt: 'asc' }],
    include: {
      items: {
        orderBy: [{ date: 'asc' }, { sl: 'asc' }],
      },
    },
  });

  if (allBills.length <= 1) return;

  // Group bills belonging to the same employee (match by employeeId or normalized employeeName)
  const groups: Array<(TaDaBill & { items: TaDaItem[] })[]> = [];

  for (const bill of allBills) {
    const bName = normalizeText(bill.employeeName);
    const bId = normalizeText(bill.employeeId);

    const existingGroup = groups.find((grp) =>
      grp.some((other) => {
        const oName = normalizeText(other.employeeName);
        const oId = normalizeText(other.employeeId);
        if (bId && oId && bId === oId) return true;
        if (bName && oName && bName === oName) return true;
        return false;
      })
    );

    if (existingGroup) {
      existingGroup.push(bill);
    } else {
      groups.push([bill]);
    }
  }

  const duplicateGroups = groups.filter((g) => g.length > 1);
  if (duplicateGroups.length === 0) return;

  for (const grp of duplicateGroups) {
    const primary = grp[0];
    const duplicates = grp.slice(1);

    // Combine all items chronologically, preserving serial sequence
    const allItems = grp.flatMap((b) => b.items || []);
    let combinedTotal = 0;

    const mergedItemsData = allItems.map((it, idx) => {
      const qty = Number(it.qty) || 1;
      const unitTaka = Number(it.unitTaka) || 0;
      const totalTaka = Number(it.totalTaka) || qty * unitTaka;
      combinedTotal += totalTaka;
      return {
        taDaBillId: primary.id,
        sl: idx + 1,
        date: it.date ? new Date(it.date) : null,
        particular: it.particular,
        vehicleName: it.vehicleName,
        qty,
        unitTaka,
        totalTaka,
        checkedBy: it.checkedBy,
      };
    });

    // Latest submissionDate & richest metadata across the group
    const latestDate = grp.reduce(
      (max, b) => (b.submissionDate > max ? b.submissionDate : max),
      primary.submissionDate
    );
    const latestBill = grp[grp.length - 1];
    const designation =
      grp.map((b) => b.designation).find((v) => v && v.trim()) || primary.designation;
    const employeeId =
      grp.map((b) => b.employeeId).find((v) => v && v.trim()) || primary.employeeId;
    const department =
      grp.map((b) => b.department).find((v) => v && v.trim()) || primary.department;
    const mergedRemarks = Array.from(
      new Set(grp.map((b) => (b.remarks || '').trim()).filter(Boolean))
    ).join(' | ');

    await prisma.$transaction(async (tx) => {
      await tx.taDaItem.deleteMany({
        where: { taDaBillId: primary.id },
      });

      if (mergedItemsData.length > 0) {
        await tx.taDaItem.createMany({
          data: mergedItemsData,
        });
      }

      await tx.taDaBill.update({
        where: { id: primary.id },
        data: {
          submissionDate: latestDate,
          designation,
          employeeId,
          department,
          totalAmount: combinedTotal,
          status: latestBill.status,
          remarks: mergedRemarks || null,
        },
      });

      await tx.taDaBill.deleteMany({
        where: { id: { in: duplicates.map((d) => d.id) } },
      });
    });
  }
};

export const getTaDaBills = async (query: TaDaFilterQuery): Promise<TaDaListResponse> => {
  // Automatically consolidate any duplicate employee bills so each user is shown in one single row
  await consolidateDuplicateTaDaBills();

  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
  const skip = (page - 1) * limit;

  const where: Prisma.TaDaBillWhereInput = {};

  if (query.status && query.status !== 'ALL') {
    where.status = query.status;
  }

  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    where.OR = [
      { billNo: { contains: term } },
      { employeeName: { contains: term } },
      { designation: { contains: term } },
      { employeeId: { contains: term } },
      { department: { contains: term } },
    ];
  }

  if (query.startDate || query.endDate) {
    where.submissionDate = {};
    if (query.startDate) where.submissionDate.gte = new Date(query.startDate);
    if (query.endDate) where.submissionDate.lte = new Date(query.endDate);
  }

  const orderBy: Prisma.TaDaBillOrderByWithRelationInput = {};
  if (query.sortBy) {
    const order = query.sortOrder === 'asc' ? 'asc' : 'desc';
    if (query.sortBy === 'billNo') orderBy.billNo = order;
    else if (query.sortBy === 'employeeName') orderBy.employeeName = order;
    else if (query.sortBy === 'totalAmount') orderBy.totalAmount = order;
    else if (query.sortBy === 'submissionDate') orderBy.submissionDate = order;
    else orderBy.submissionDate = 'desc';
  } else {
    orderBy.submissionDate = 'desc';
  }

  const [items, total, aggregate, pendingCount, approvedCount, paidCount] = await Promise.all([
    prisma.taDaBill.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        items: {
          orderBy: { sl: 'asc' },
        },
      },
    }),
    prisma.taDaBill.count({ where }),
    prisma.taDaBill.aggregate({
      where,
      _sum: { totalAmount: true },
    }),
    prisma.taDaBill.count({ where: { ...where, status: 'PENDING' } }),
    prisma.taDaBill.count({ where: { ...where, status: 'APPROVED' } }),
    prisma.taDaBill.count({ where: { ...where, status: 'PAID' } }),
  ]);

  return {
    items: items.map(formatTaDaBill),
    total,
    totalAmount: Number(aggregate._sum.totalAmount || 0),
    totalPendingCount: pendingCount,
    totalApprovedCount: approvedCount,
    totalPaidCount: paidCount,
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
  };
};

export const getTaDaBillById = async (id: string): Promise<TaDaBillRecord> => {
  const bill = await prisma.taDaBill.findUnique({
    where: { id },
    include: {
      items: {
        orderBy: { sl: 'asc' },
      },
    },
  });

  if (!bill) {
    throw new AppError('TA/DA bill not found.', 404);
  }

  return formatTaDaBill(bill);
};

export const createTaDaBill = async (
  input: CreateTaDaBillInput,
  userId?: string
): Promise<TaDaBillRecord> => {
  if (!input.employeeName || !input.employeeName.trim()) {
    throw new AppError('Employee name is required.', 400);
  }

  const rawItems = input.items && input.items.length > 0 ? input.items : [];
  let calculatedTotal = 0;

  const preparedItems = rawItems.map((item, idx) => {
    const qty = Number(item.qty) || 1;
    const unitTaka = Number(item.unitTaka) || 0;
    const totalTaka = item.totalTaka !== undefined ? Number(item.totalTaka) : qty * unitTaka;
    calculatedTotal += totalTaka;

    return {
      date: item.date ? new Date(item.date) : null,
      particular: item.particular?.trim() || `Travel / Expense ${idx + 1}`,
      vehicleName: item.vehicleName?.trim() || null,
      qty,
      unitTaka,
      totalTaka,
      checkedBy: item.checkedBy?.trim() || null,
    };
  });

  // Check if this employee already has an existing TA/DA bill — if so, merge into the same record!
  const existingEmployeeBill = await findExistingBillForEmployee(
    input.employeeName,
    input.employeeId
  );

  if (existingEmployeeBill) {
    const startSl = existingEmployeeBill.items.length + 1;
    const newSubmissionDate = new Date(input.submissionDate || Date.now());
    const latestSubmissionDate =
      newSubmissionDate > existingEmployeeBill.submissionDate
        ? newSubmissionDate
        : existingEmployeeBill.submissionDate;

    const existingTotal = existingEmployeeBill.items.reduce(
      (sum, it) => sum + Number(it.totalTaka || 0),
      0
    );
    const updatedTotalAmount = existingTotal + calculatedTotal;

    const incomingRemarks = input.remarks?.trim();
    const existingRemarks = existingEmployeeBill.remarks?.trim();
    let mergedRemarks = existingRemarks || null;
    if (incomingRemarks) {
      if (!existingRemarks) {
        mergedRemarks = incomingRemarks;
      } else if (!existingRemarks.includes(incomingRemarks)) {
        mergedRemarks = `${existingRemarks} | ${incomingRemarks}`;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (preparedItems.length > 0) {
        await tx.taDaItem.createMany({
          data: preparedItems.map((it, idx) => ({
            ...it,
            sl: startSl + idx,
            taDaBillId: existingEmployeeBill.id,
          })),
        });
      }

      return tx.taDaBill.update({
        where: { id: existingEmployeeBill.id },
        data: {
          submissionDate: latestSubmissionDate,
          designation: input.designation?.trim() || existingEmployeeBill.designation,
          employeeId: input.employeeId?.trim() || existingEmployeeBill.employeeId,
          department: input.department?.trim() || existingEmployeeBill.department,
          totalAmount: updatedTotalAmount,
          status: input.status || existingEmployeeBill.status,
          receivedBy: input.receivedBy?.trim() || existingEmployeeBill.receivedBy,
          checkedBy: input.checkedBy?.trim() || existingEmployeeBill.checkedBy,
          approvedBy: input.approvedBy?.trim() || existingEmployeeBill.approvedBy,
          remarks: mergedRemarks,
        },
        include: {
          items: {
            orderBy: { sl: 'asc' },
          },
        },
      });
    });

    return formatTaDaBill(updated);
  }

  // Otherwise, create a brand-new TA/DA bill for this employee
  const billNo = input.billNo?.trim() || (await generateNextTaDaBillNo());

  const existing = await prisma.taDaBill.findUnique({
    where: { billNo },
  });
  if (existing) {
    throw new AppError(`TA/DA bill number ${billNo} already exists.`, 400);
  }

  const itemsData = preparedItems.map((item, idx) => ({
    ...item,
    sl: idx + 1,
  }));

  const created = await prisma.taDaBill.create({
    data: {
      billNo,
      submissionDate: new Date(input.submissionDate || Date.now()),
      employeeName: input.employeeName.trim(),
      designation: input.designation?.trim() || null,
      employeeId: input.employeeId?.trim() || null,
      department: input.department?.trim() || null,
      totalAmount: calculatedTotal,
      status: input.status || 'PENDING',
      receivedBy: input.receivedBy?.trim() || null,
      checkedBy: input.checkedBy?.trim() || null,
      approvedBy: input.approvedBy?.trim() || null,
      remarks: input.remarks?.trim() || null,
      createdById: userId || null,
      items: {
        create: itemsData,
      },
    },
    include: {
      items: {
        orderBy: { sl: 'asc' },
      },
    },
  });

  return formatTaDaBill(created);
};

export const updateTaDaBill = async (
  id: string,
  input: UpdateTaDaBillInput
): Promise<TaDaBillRecord> => {
  const existing = await prisma.taDaBill.findUnique({
    where: { id },
    include: { items: true },
  });

  if (!existing) {
    throw new AppError('TA/DA bill not found.', 404);
  }

  if (input.billNo && input.billNo !== existing.billNo) {
    const duplicate = await prisma.taDaBill.findUnique({
      where: { billNo: input.billNo },
    });
    if (duplicate) {
      throw new AppError(`TA/DA bill number ${input.billNo} already exists.`, 400);
    }
  }

  let itemsCreateOrReplace = false;
  let newItemsData: { sl: number; date: Date | null; particular: string; vehicleName: string | null; qty: number; unitTaka: number; totalTaka: number; checkedBy: string | null }[] = [];
  let calculatedTotal = Number(existing.totalAmount);

  if (input.items && Array.isArray(input.items)) {
    itemsCreateOrReplace = true;
    calculatedTotal = 0;
    newItemsData = input.items.map((item, idx) => {
      const qty = Number(item.qty) || 1;
      const unitTaka = Number(item.unitTaka) || 0;
      const totalTaka = item.totalTaka !== undefined ? Number(item.totalTaka) : qty * unitTaka;
      calculatedTotal += totalTaka;

      return {
        sl: idx + 1,
        date: item.date ? new Date(item.date) : null,
        particular: item.particular?.trim() || `Item ${idx + 1}`,
        vehicleName: item.vehicleName?.trim() || null,
        qty,
        unitTaka,
        totalTaka,
        checkedBy: item.checkedBy?.trim() || null,
      };
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (itemsCreateOrReplace) {
      await tx.taDaItem.deleteMany({
        where: { taDaBillId: id },
      });
      await tx.taDaItem.createMany({
        data: newItemsData.map((d) => ({ ...d, taDaBillId: id })),
      });
    }

    return tx.taDaBill.update({
      where: { id },
      data: {
        billNo: input.billNo?.trim() || existing.billNo,
        submissionDate: input.submissionDate ? new Date(input.submissionDate) : existing.submissionDate,
        employeeName: input.employeeName?.trim() || existing.employeeName,
        designation: input.designation !== undefined ? input.designation?.trim() || null : existing.designation,
        employeeId: input.employeeId !== undefined ? input.employeeId?.trim() || null : existing.employeeId,
        department: input.department !== undefined ? input.department?.trim() || null : existing.department,
        totalAmount: calculatedTotal,
        status: input.status || existing.status,
        receivedBy: input.receivedBy !== undefined ? input.receivedBy?.trim() || null : existing.receivedBy,
        checkedBy: input.checkedBy !== undefined ? input.checkedBy?.trim() || null : existing.checkedBy,
        approvedBy: input.approvedBy !== undefined ? input.approvedBy?.trim() || null : existing.approvedBy,
        remarks: input.remarks !== undefined ? input.remarks?.trim() || null : existing.remarks,
      },
      include: {
        items: {
          orderBy: { sl: 'asc' },
        },
      },
    });
  });

  return formatTaDaBill(updated);
};

export const deleteTaDaBill = async (id: string): Promise<void> => {
  const existing = await prisma.taDaBill.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('TA/DA bill not found.', 404);
  }

  await prisma.taDaBill.delete({ where: { id } });
};

export const bulkDeleteTaDaBills = async (ids: string[]): Promise<number> => {
  if (!ids || ids.length === 0) {
    throw new AppError('No TA/DA bill IDs provided for deletion.', 400);
  }

  const result = await prisma.taDaBill.deleteMany({
    where: { id: { in: ids } },
  });

  return result.count;
};

/**
 * Build a clean formatted worksheet for a single employee's TA/DA list.
 */
const buildEmployeeTaDaWorksheet = (bill: TaDaBillRecord): XLSX.WorkSheet => {
  const items = bill.items || [];
  const totalQty = items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  const grandTotal = items.reduce((sum, it) => sum + (Number(it.totalTaka) || 0), 0);

  const sheetRows: (string | number)[][] = [
    ['1 Service & Repair Technology — TA / DA Claim Sheet'],
    ['Plot No 02, Road No 12, DIT Project, Middle Badda, Dhaka-1212'],
    [],
    [
      'Employee Name:',
      bill.employeeName,
      '',
      'Employee ID:',
      bill.employeeId || '-',
      '',
      'Voucher No:',
      bill.billNo,
    ],
    [
      'Designation:',
      bill.designation || '-',
      '',
      'Department:',
      bill.department || '-',
      '',
      'Status:',
      bill.status,
    ],
    [
      'Last Submission Date:',
      bill.submissionDate,
      '',
      'Total TA/DA Entries:',
      items.length,
      '',
      'Grand Total (BDT):',
      grandTotal,
    ],
    [],
    [
      'S/N',
      'Date',
      'Particular / Journey Details',
      'Vehicle Name',
      'Qty',
      'Unit Taka (BDT)',
      'Total Taka (BDT)',
      'Checked By',
    ],
  ];

  items.forEach((it, idx) => {
    sheetRows.push([
      idx + 1,
      it.date ? formatDateStr(it.date) : '',
      it.particular || '',
      it.vehicleName || '-',
      Number(it.qty) || 1,
      Number(it.unitTaka) || 0,
      Number(it.totalTaka) || 0,
      it.checkedBy || 'Admin',
    ]);
  });

  sheetRows.push([
    '',
    '',
    'GRAND TOTAL (BDT)',
    '',
    totalQty,
    '',
    grandTotal,
    bill.status,
  ]);

  sheetRows.push([]);
  sheetRows.push([
    'Received By:',
    bill.receivedBy || '1 Service & Repair Technology',
    '',
    'Checked By:',
    bill.checkedBy || 'Accounts Department',
    '',
    'Approved By:',
    bill.approvedBy || 'Managing Authority',
  ]);

  if (bill.remarks) {
    sheetRows.push(['Remarks:', bill.remarks]);
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  ws['!cols'] = [
    { wch: 8 },  // S/N
    { wch: 14 }, // Date
    { wch: 46 }, // Particular
    { wch: 20 }, // Vehicle Name
    { wch: 8 },  // Qty
    { wch: 16 }, // Unit Taka
    { wch: 18 }, // Total Taka
    { wch: 18 }, // Checked By
  ];
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } },
  ];

  return ws;
};

/**
 * Export ONE employee's entire TA/DA list into a single Excel (.xlsx) sheet.
 */
export const exportSingleTaDaExcel = async (
  id: string
): Promise<{ buffer: Buffer; filename: string }> => {
  await consolidateDuplicateTaDaBills();

  const bill = await getTaDaBillById(id);
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  const sheetName = sanitizeExcelSheetName(bill.employeeName, usedNames);
  const ws = buildEmployeeTaDaWorksheet(bill);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const safeEmp = bill.employeeName
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Employee';
  const dateTag = new Date().toISOString().split('T')[0];

  return {
    buffer,
    filename: `TADA-${safeEmp}-${dateTag}.xlsx`,
  };
};

/**
 * Export all matching TA/DA bills to a multi-sheet Excel (.xlsx) workbook:
 * - Sheet 1: Summary (one row per employee)
 * - Sheet 2..N: One dedicated sheet per employee with all their TA/DA entries listed sequentially
 */
export const exportAllTaDaExcel = async (
  query: TaDaFilterQuery
): Promise<{ buffer: Buffer; filename: string }> => {
  await consolidateDuplicateTaDaBills();

  const where: Prisma.TaDaBillWhereInput = {};
  if (query.status && query.status !== 'ALL') where.status = query.status;
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    where.OR = [
      { billNo: { contains: term } },
      { employeeName: { contains: term } },
      { designation: { contains: term } },
      { employeeId: { contains: term } },
      { department: { contains: term } },
    ];
  }
  if (query.startDate || query.endDate) {
    where.submissionDate = {};
    if (query.startDate) where.submissionDate.gte = new Date(query.startDate);
    if (query.endDate) where.submissionDate.lte = new Date(query.endDate);
  }

  const billsRaw = await prisma.taDaBill.findMany({
    where,
    orderBy: { submissionDate: 'desc' },
    include: {
      items: {
        orderBy: { sl: 'asc' },
      },
    },
  });

  const bills = billsRaw.map(formatTaDaBill);
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  // 1. Summary Sheet (1 row per employee)
  const summaryRows: (string | number)[][] = [
    ['1 Service & Repair Technology — Consolidated TA/DA Report'],
    [`Generated On: ${new Date().toISOString().split('T')[0]}`],
    [],
    [
      'S/N',
      'Voucher No',
      'Employee Name',
      'Employee ID',
      'Designation',
      'Department',
      'Last Submission Date',
      'Total TA/DA Items',
      'Total Claim (BDT)',
      'Status',
    ],
  ];

  let totalItemsCount = 0;
  let grandTotalAll = 0;

  bills.forEach((b, idx) => {
    const count = (b.items || []).length;
    totalItemsCount += count;
    grandTotalAll += Number(b.totalAmount || 0);
    summaryRows.push([
      idx + 1,
      b.billNo,
      b.employeeName,
      b.employeeId || '-',
      b.designation || '-',
      b.department || '-',
      b.submissionDate,
      count,
      Number(b.totalAmount || 0),
      b.status,
    ]);
  });

  summaryRows.push([
    '',
    '',
    'GRAND TOTAL',
    '',
    '',
    '',
    '',
    totalItemsCount,
    grandTotalAll,
    '',
  ]);

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 26 },
    { wch: 26 },
    { wch: 18 },
    { wch: 16 },
    { wch: 18 },
    { wch: 12 },
  ];
  summarySheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, sanitizeExcelSheetName('TA-DA Summary', usedNames));

  // 2. Individual Sheet per Employee (all multiple TA/DA entries in one sheet as a list)
  for (const bill of bills) {
    const empSheetName = sanitizeExcelSheetName(bill.employeeName, usedNames);
    const empSheet = buildEmployeeTaDaWorksheet(bill);
    XLSX.utils.book_append_sheet(wb, empSheet, empSheetName);
  }

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const dateTag = new Date().toISOString().split('T')[0];

  return {
    buffer,
    filename: `TADA-Consolidated-Report-${dateTag}.xlsx`,
  };
};

export const exportTaDaCsv = async (query: TaDaFilterQuery): Promise<string> => {
  await consolidateDuplicateTaDaBills();

  const where: Prisma.TaDaBillWhereInput = {};

  if (query.status && query.status !== 'ALL') where.status = query.status;
  if (query.search && query.search.trim()) {
    const term = query.search.trim();
    where.OR = [
      { billNo: { contains: term } },
      { employeeName: { contains: term } },
      { designation: { contains: term } },
      { employeeId: { contains: term } },
      { department: { contains: term } },
    ];
  }
  if (query.startDate || query.endDate) {
    where.submissionDate = {};
    if (query.startDate) where.submissionDate.gte = new Date(query.startDate);
    if (query.endDate) where.submissionDate.lte = new Date(query.endDate);
  }

  const bills = await prisma.taDaBill.findMany({
    where,
    orderBy: { submissionDate: 'desc' },
    include: { items: { orderBy: { sl: 'asc' } } },
  });

  const headers = [
    'Bill No',
    'Submission Date',
    'Employee Name',
    'Designation',
    'Employee ID',
    'Total Entries',
    'Total Amount (BDT)',
    'Status',
    'Received By',
    'Checked By',
    'Approved By',
  ];

  const rows = bills.map((b) => [
    `"${b.billNo}"`,
    `"${formatDateStr(b.submissionDate)}"`,
    `"${(b.employeeName || '').replace(/"/g, '""')}"`,
    `"${(b.designation || '').replace(/"/g, '""')}"`,
    `"${(b.employeeId || '').replace(/"/g, '""')}"`,
    `"${(b.items || []).length}"`,
    `"${b.totalAmount}"`,
    `"${b.status}"`,
    `"${(b.receivedBy || '').replace(/"/g, '""')}"`,
    `"${(b.checkedBy || '').replace(/"/g, '""')}"`,
    `"${(b.approvedBy || '').replace(/"/g, '""')}"`,
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
};
