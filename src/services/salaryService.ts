import ExcelJS from 'exceljs';
import { prisma } from '../config/prisma';
import { SalaryRecord, Prisma } from '@prisma/client';
import { 
  SalaryRecordData, 
  CreateSalaryInput, 
  UpdateSalaryInput, 
  SalaryFilterQuery, 
  SalaryListResponse, 
  SalaryPaymentStatus 
} from '../types';
import { AppError } from '../utils/appError';

export const formatSalary = (s: SalaryRecord): SalaryRecordData => ({
  id: s.id,
  month: s.month,
  employeeIdRef: s.employeeIdRef,
  employeeName: s.employeeName,
  employeeCode: s.employeeCode,
  designation: s.designation,
  department: s.department,
  basicSalary: Number(s.basicSalary),
  allowance: Number(s.allowance),
  totalDays: s.totalDays,
  presentDays: s.presentDays,
  absentDays: s.absentDays,
  totalEarnings: Number(s.totalEarnings),
  advanceLoan: Number(s.advanceLoan),
  previousDue: Number(s.previousDue),
  netPayable: Number(s.netPayable),
  paidAmount: Number(s.paidAmount),
  dueAmount: Number(s.dueAmount),
  paymentStatus: s.paymentStatus as SalaryPaymentStatus,
  paymentMethod: s.paymentMethod,
  paymentDate: s.paymentDate ? s.paymentDate.toISOString().split('T')[0] : null,
  notes: s.notes,
  createdById: s.createdById,
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
});

// Calculate dynamic fields according to company salary sheet formula
export const computeSalaryCalculations = (params: {
  basicSalary: number;
  allowance?: number;
  totalDays?: number;
  presentDays?: number;
  advanceLoan?: number;
  previousDue?: number;
  paidAmount?: number;
}) => {
  const basicSalary = Math.max(0, Number(params.basicSalary) || 0);
  const allowance = Math.max(0, Number(params.allowance) || 0);
  const totalDays = Math.max(1, Number(params.totalDays) || 30);
  const presentDays = Math.min(totalDays, Math.max(0, Number(params.presentDays ?? totalDays)));
  const absentDays = Math.max(0, totalDays - presentDays);

  // Daily basic rate = Basic / totalDays
  // Total Earnings = (dailyRate * presentDays) + allowance
  const dailyRate = basicSalary / totalDays;
  const earnedBasic = dailyRate * presentDays;
  const totalEarnings = Math.round((earnedBasic + allowance) * 100) / 100;

  const advanceLoan = Math.max(0, Number(params.advanceLoan) || 0);
  const previousDue = Math.max(0, Number(params.previousDue) || 0);

  // Net Salary Payable = Total Earnings - Advance Loan
  const netPayable = Math.max(0, Math.round((totalEarnings - advanceLoan) * 100) / 100);

  // Total Owed = Net Payable + Previous Month Due
  const totalOwed = Math.round((netPayable + previousDue) * 100) / 100;

  const paidAmount = Math.max(0, Number(params.paidAmount) || 0);
  const dueAmount = Math.max(0, Math.round((totalOwed - paidAmount) * 100) / 100);

  // Dynamic Payment Status
  let paymentStatus: SalaryPaymentStatus = 'UNPAID';
  if (paidAmount >= totalOwed && totalOwed > 0) {
    paymentStatus = 'PAID';
  } else if (paidAmount > 0 && dueAmount > 0) {
    paymentStatus = 'PARTIAL';
  } else if (totalOwed === 0 && paidAmount === 0) {
    paymentStatus = 'PAID';
  } else {
    paymentStatus = 'UNPAID';
  }

  return {
    basicSalary,
    allowance,
    totalDays,
    presentDays,
    absentDays,
    totalEarnings,
    advanceLoan,
    previousDue,
    netPayable,
    paidAmount,
    dueAmount,
    paymentStatus,
  };
};

export const getSalaryRecords = async (query: SalaryFilterQuery): Promise<SalaryListResponse> => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Math.min(100, Number(query.limit) || 15));
  const skip = (page - 1) * limit;

  const where: Prisma.SalaryRecordWhereInput = {};

  if (query.month && query.month !== 'ALL' && query.month.trim()) {
    where.month = query.month.trim();
  }

  if (query.department && query.department !== 'ALL' && query.department.trim()) {
    where.department = query.department.trim();
  }

  if (query.status && query.status !== 'ALL') {
    where.paymentStatus = query.status;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    where.OR = [
      { employeeName: { contains: s } },
      { employeeCode: { contains: s } },
      { designation: { contains: s } },
      { department: { contains: s } },
      { paymentMethod: { contains: s } },
    ];
  }

  const orderBy: Prisma.SalaryRecordOrderByWithRelationInput = {};
  const validSortCols = ['month', 'employeeCode', 'employeeName', 'totalEarnings', 'netPayable', 'paidAmount', 'dueAmount', 'createdAt'];
  const sortCol = query.sortBy && validSortCols.includes(query.sortBy) ? query.sortBy : 'createdAt';
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';
  orderBy[sortCol as keyof Prisma.SalaryRecordOrderByWithRelationInput] = sortOrder;

  const [items, total, allRecords, monthsGroup] = await Promise.all([
    prisma.salaryRecord.findMany({
      where,
      skip,
      take: limit,
      orderBy,
    }),
    prisma.salaryRecord.count({ where }),
    prisma.salaryRecord.findMany({
      where,
      select: {
        totalEarnings: true,
        netPayable: true,
        paidAmount: true,
        dueAmount: true,
        advanceLoan: true,
      },
    }),
    prisma.salaryRecord.groupBy({
      by: ['month'],
      orderBy: { month: 'desc' },
    }),
  ]);

  let totalEarnings = 0;
  let totalNetPayable = 0;
  let totalPaid = 0;
  let totalDue = 0;
  let totalAdvanceLoan = 0;

  for (const it of allRecords) {
    totalEarnings += Number(it.totalEarnings);
    totalNetPayable += Number(it.netPayable);
    totalPaid += Number(it.paidAmount);
    totalDue += Number(it.dueAmount);
    totalAdvanceLoan += Number(it.advanceLoan);
  }

  return {
    items: items.map(formatSalary),
    total,
    totalEarnings,
    totalNetPayable,
    totalPaid,
    totalDue,
    totalAdvanceLoan,
    totalEmployees: total,
    distinctMonths: monthsGroup.map((m) => m.month),
    page,
    limit,
    totalPages: Math.ceil(total / limit) || 1,
  };
};

export const getSalaryRecordById = async (id: string): Promise<SalaryRecordData> => {
  const item = await prisma.salaryRecord.findUnique({
    where: { id },
  });

  if (!item) {
    throw new AppError('Salary record not found', 404);
  }

  return formatSalary(item);
};

export const createSalaryRecord = async (
  input: CreateSalaryInput,
  userId?: string
): Promise<SalaryRecordData> => {
  if (!input.month || !input.month.trim()) {
    throw new AppError('Salary Month is required (e.g. "Jun 2026")', 400);
  }

  if (!input.employeeName || !input.employeeName.trim()) {
    throw new AppError('Employee Name is required', 400);
  }

  const calc = computeSalaryCalculations({
    basicSalary: input.basicSalary,
    allowance: input.allowance,
    totalDays: input.totalDays,
    presentDays: input.presentDays,
    advanceLoan: input.advanceLoan,
    previousDue: input.previousDue,
    paidAmount: input.paidAmount,
  });

  const record = await prisma.salaryRecord.create({
    data: {
      month: input.month.trim(),
      employeeIdRef: input.employeeIdRef || null,
      employeeName: input.employeeName.trim(),
      employeeCode: input.employeeCode?.trim() || 'EMP',
      designation: input.designation?.trim() || 'Staff',
      department: input.department?.trim() || 'Operations',
      basicSalary: new Prisma.Decimal(calc.basicSalary),
      allowance: new Prisma.Decimal(calc.allowance),
      totalDays: calc.totalDays,
      presentDays: calc.presentDays,
      absentDays: calc.absentDays,
      totalEarnings: new Prisma.Decimal(calc.totalEarnings),
      advanceLoan: new Prisma.Decimal(calc.advanceLoan),
      previousDue: new Prisma.Decimal(calc.previousDue),
      netPayable: new Prisma.Decimal(calc.netPayable),
      paidAmount: new Prisma.Decimal(calc.paidAmount),
      dueAmount: new Prisma.Decimal(calc.dueAmount),
      paymentStatus: calc.paymentStatus,
      paymentMethod: input.paymentMethod?.trim() || null,
      paymentDate: input.paymentDate ? new Date(input.paymentDate) : (calc.paidAmount > 0 ? new Date() : null),
      notes: input.notes?.trim() || null,
      createdById: userId || null,
    },
  });

  return formatSalary(record);
};

export const updateSalaryRecord = async (
  id: string,
  input: UpdateSalaryInput
): Promise<SalaryRecordData> => {
  const existing = await prisma.salaryRecord.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Salary record not found', 404);
  }

  const calc = computeSalaryCalculations({
    basicSalary: input.basicSalary !== undefined ? input.basicSalary : Number(existing.basicSalary),
    allowance: input.allowance !== undefined ? input.allowance : Number(existing.allowance),
    totalDays: input.totalDays !== undefined ? input.totalDays : existing.totalDays,
    presentDays: input.presentDays !== undefined ? input.presentDays : existing.presentDays,
    advanceLoan: input.advanceLoan !== undefined ? input.advanceLoan : Number(existing.advanceLoan),
    previousDue: input.previousDue !== undefined ? input.previousDue : Number(existing.previousDue),
    paidAmount: input.paidAmount !== undefined ? input.paidAmount : Number(existing.paidAmount),
  });

  const updated = await prisma.salaryRecord.update({
    where: { id },
    data: {
      month: input.month !== undefined ? input.month.trim() : existing.month,
      employeeName: input.employeeName !== undefined ? input.employeeName.trim() : existing.employeeName,
      employeeCode: input.employeeCode !== undefined ? input.employeeCode.trim() : existing.employeeCode,
      designation: input.designation !== undefined ? input.designation.trim() : existing.designation,
      department: input.department !== undefined ? input.department.trim() : existing.department,
      basicSalary: new Prisma.Decimal(calc.basicSalary),
      allowance: new Prisma.Decimal(calc.allowance),
      totalDays: calc.totalDays,
      presentDays: calc.presentDays,
      absentDays: calc.absentDays,
      totalEarnings: new Prisma.Decimal(calc.totalEarnings),
      advanceLoan: new Prisma.Decimal(calc.advanceLoan),
      previousDue: new Prisma.Decimal(calc.previousDue),
      netPayable: new Prisma.Decimal(calc.netPayable),
      paidAmount: new Prisma.Decimal(calc.paidAmount),
      dueAmount: new Prisma.Decimal(calc.dueAmount),
      paymentStatus: calc.paymentStatus,
      paymentMethod: input.paymentMethod !== undefined ? (input.paymentMethod?.trim() || null) : existing.paymentMethod,
      paymentDate: input.paymentDate !== undefined 
        ? (input.paymentDate ? new Date(input.paymentDate) : null) 
        : existing.paymentDate,
      notes: input.notes !== undefined ? (input.notes?.trim() || null) : existing.notes,
    },
  });

  return formatSalary(updated);
};

export const deleteSalaryRecord = async (id: string): Promise<void> => {
  const existing = await prisma.salaryRecord.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError('Salary record not found', 404);
  }

  await prisma.salaryRecord.delete({ where: { id } });
};

export const bulkDeleteSalaryRecords = async (ids: string[]): Promise<number> => {
  if (!ids || ids.length === 0) return 0;
  const res = await prisma.salaryRecord.deleteMany({
    where: { id: { in: ids } },
  });
  return res.count;
};

export const exportSalaryCsv = async (query: SalaryFilterQuery): Promise<string> => {
  const where: Prisma.SalaryRecordWhereInput = {};

  if (query.month && query.month !== 'ALL' && query.month.trim()) {
    where.month = query.month.trim();
  }

  if (query.department && query.department !== 'ALL' && query.department.trim()) {
    where.department = query.department.trim();
  }

  if (query.status && query.status !== 'ALL') {
    where.paymentStatus = query.status;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    where.OR = [
      { employeeName: { contains: s } },
      { employeeCode: { contains: s } },
      { designation: { contains: s } },
      { department: { contains: s } },
    ];
  }

  const items = await prisma.salaryRecord.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });

  const header = [
    'SL No',
    'Employee Name',
    'Employee ID',
    'Designation',
    'Department',
    'Basic Salary',
    'Mobile & other allowance',
    'Present Days',
    'Absent Days',
    'Total Earnings',
    'Advance loan',
    'Previous month Due Amount',
    'Net Salary Payable',
    'Paid Amount',
    'Due Amount',
    'Cash/Method',
    'Payment Status',
  ];

  const rows = items.map((r, idx) => [
    idx + 1,
    `"${r.employeeName.replace(/"/g, '""')}"`,
    `"${r.employeeCode}"`,
    `"${r.designation.replace(/"/g, '""')}"`,
    `"${r.department.replace(/"/g, '""')}"`,
    Number(r.basicSalary).toFixed(2),
    Number(r.allowance).toFixed(2),
    r.presentDays,
    r.absentDays,
    Number(r.totalEarnings).toFixed(2),
    Number(r.advanceLoan).toFixed(2),
    Number(r.previousDue).toFixed(2),
    Number(r.netPayable).toFixed(2),
    Number(r.paidAmount).toFixed(2),
    Number(r.dueAmount).toFixed(2),
    `"${(r.paymentMethod || '').replace(/"/g, '""')}"`,
    r.paymentStatus,
  ]);

  return '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
};

export const exportSalaryExcel = async (
  query: SalaryFilterQuery
): Promise<{ buffer: Buffer; filename: string }> => {
  const where: Prisma.SalaryRecordWhereInput = {};

  if (query.month && query.month !== 'ALL' && query.month.trim()) {
    where.month = query.month.trim();
  }

  if (query.department && query.department !== 'ALL' && query.department.trim()) {
    where.department = query.department.trim();
  }

  if (query.status && query.status !== 'ALL') {
    where.paymentStatus = query.status;
  }

  if (query.search && query.search.trim()) {
    const s = query.search.trim();
    where.OR = [
      { employeeName: { contains: s } },
      { employeeCode: { contains: s } },
      { designation: { contains: s } },
      { department: { contains: s } },
    ];
  }

  const items = await prisma.salaryRecord.findMany({
    where,
    orderBy: [{ employeeCode: 'asc' }, { createdAt: 'asc' }],
  });

  // Determine month label for Row 8 title and filename
  let monthLabel = 'All Months';
  if (query.month && query.month !== 'ALL' && query.month.trim()) {
    monthLabel = query.month.trim();
  } else if (items.length > 0) {
    const uniqueMonths = Array.from(new Set(items.map((i) => i.month).filter(Boolean)));
    if (uniqueMonths.length === 1) {
      monthLabel = uniqueMonths[0];
    }
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = '1 Service & Repair Technology';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Sheet1', {
    views: [{ zoomScale: 70, zoomScaleNormal: 70 }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: 'landscape',
      scale: 55,
      margins: {
        left: 0.7,
        right: 0.7,
        top: 0.75,
        bottom: 0.75,
        header: 0.3,
        footer: 0.3,
      },
    },
  });

  // Exact 17 column widths matching reference "Salary Seat ( Jun 2026).xlsx"
  const colWidths = [
    7.3,  // A: SL No
    22.7, // B: Employee Name
    11.6, // C: Employee ID
    13.0, // D: Designation
    14.4, // E: Department
    13.6, // F: Basic Salary
    15.2, // G: Mobile & other allowance
    9.3,  // H: Present Days
    9.3,  // I: Absent Days
    14.6, // J: Total Earnings
    12.3, // K: Advance loan
    13.5, // L: Previous month Due Amount
    12.5, // M: Net Salary Payable
    13.2, // N: Paid Amount
    12.2, // O: Due Amount
    13.2, // P: Cash/Bank/MFS
    23.7, // Q: Employee Signature
  ];
  sheet.columns = colWidths.map((width) => ({ width }));

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  // Rows 1-7: Merged Company Header ("1 service & Repair Technology")
  for (let r = 1; r <= 7; r++) {
    sheet.getRow(r).height = 10;
  }
  sheet.mergeCells('A1:Q7');
  const titleCell = sheet.getCell('A1');
  titleCell.value = '1 service & Repair Technology';
  titleCell.font = { name: 'Calibri', size: 22, bold: true, color: { argb: 'FF000000' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFFFFF' },
  };

  // Row 8: Merged Subtitle ("Salary Seat (Jun 2026)")
  sheet.getRow(8).height = 33.5;
  sheet.mergeCells('A8:Q8');
  const subtitleCell = sheet.getCell('A8');
  subtitleCell.value = `Salary Seat (${monthLabel})`;
  subtitleCell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FF000000' } };
  subtitleCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  for (let c = 1; c <= 17; c++) {
    sheet.getCell(8, c).border = {
      bottom: { style: 'thin', color: { argb: 'FF000000' } },
    };
  }

  // Row 9: Exact Column Headers with light gray fill (#D9D9D9)
  const headers = [
    'SL No',
    'Employee Name',
    'Employee\n ID',
    'Designation',
    'Department',
    'Basic \nSalary',
    'Mobile & other allowance',
    'Present \nDays',
    'Absent \nDays',
    'Total \nEarnings',
    'Advance \nloan',
    'Previous month Due \nAmount',
    'Net Salary \nPayable',
    'Paid \nAmount',
    'Due \nAmount',
    'Cash/Bank/\nMFS',
    'Employee \nSignature',
  ];

  const headerRow = sheet.getRow(9);
  headerRow.height = 86.5;
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { name: 'Calibri', size: 12, bold: false, color: { argb: 'FF000000' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFD9D9D9' },
    };
    cell.border = thinBorder;
  });

  // Currency columns (1-based indices): Basic(6), Allowance(7), Earnings(10), Advance(11), PrevDue(12), NetPayable(13), Paid(14), Due(15)
  const currencyCols = new Set([6, 7, 10, 11, 12, 13, 14, 15]);
  const intCols = new Set([8, 9]);

  // Rows 10+: Employee Salary Records (height 56pt for signatures)
  items.forEach((rec, idx) => {
    const rowIndex = 10 + idx;
    const row = sheet.getRow(rowIndex);
    row.height = 56;

    const codeTrim = (rec.employeeCode || '').trim();
    const numericCode = /^\d+$/.test(codeTrim) ? Number(codeTrim) : codeTrim;

    const rowValues: (string | number)[] = [
      idx + 1,
      rec.employeeName || '',
      numericCode,
      rec.designation || '',
      rec.department || '',
      Number(rec.basicSalary) || 0,
      Number(rec.allowance) || 0,
      Number(rec.presentDays) || 0,
      Number(rec.absentDays) || 0,
      Number(rec.totalEarnings) || 0,
      Number(rec.advanceLoan) || 0,
      Number(rec.previousDue) || 0,
      Number(rec.netPayable) || 0,
      Number(rec.paidAmount) || 0,
      Number(rec.dueAmount) || 0,
      rec.paymentMethod || '',
      '', // Blank Employee Signature column
    ];

    rowValues.forEach((val, cIdx) => {
      const colNum = cIdx + 1;
      const cell = row.getCell(colNum);
      cell.value = val;
      cell.border = thinBorder;

      if (colNum === 1) {
        cell.font = { name: 'Calibri', size: 14, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum === 2) {
        cell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      } else if (colNum === 3 || colNum === 5) {
        cell.font = { name: 'Calibri', size: 14, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      } else if (colNum === 4) {
        cell.font = { name: 'Calibri', size: 12, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      } else if (currencyCols.has(colNum)) {
        cell.font = { name: 'Calibri', size: 13, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.numFmt = '#,##0.00';
      } else if (intCols.has(colNum)) {
        cell.font = { name: 'Calibri', size: 13, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.numFmt = '0';
      } else {
        cell.font = { name: 'Calibri', size: 13, color: { argb: 'FF000000' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }
    });
  });

  // Pad blank bordered rows matching exact reference template (Rows 10-23 at 56pt, Rows 24-50 at 29pt)
  const lastTallRow = Math.max(23, 9 + items.length);
  for (let r = 10 + items.length; r <= lastTallRow; r++) {
    const row = sheet.getRow(r);
    row.height = 56;
    for (let c = 1; c <= 17; c++) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: c <= 5 ? 14 : 13, color: { argb: 'FF000000' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      if (currencyCols.has(c)) cell.numFmt = '#,##0.00';
    }
  }

  const lastSheetRow = Math.max(50, lastTallRow);
  for (let r = lastTallRow + 1; r <= lastSheetRow; r++) {
    const row = sheet.getRow(r);
    row.height = 29;
    for (let c = 1; c <= 17; c++) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: c <= 5 ? 11 : 13, color: { argb: 'FF000000' } };
      if (c === 1) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      if (currencyCols.has(c)) cell.numFmt = '#,##0.00';
    }
  }

  const rawBuffer = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.from(rawBuffer as ArrayBuffer);
  const safeMonth = monthLabel.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  const filename = `Salary Seat ( ${safeMonth}).xlsx`;

  return { buffer, filename };
};

