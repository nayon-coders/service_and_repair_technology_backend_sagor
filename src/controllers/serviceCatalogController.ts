import { Request, Response } from 'express';
import { prisma } from '../config/prisma';

export interface ServiceCatalogItem {
  id: string;
  name: string;
  price: number;
  category?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_SERVICES: ServiceCatalogItem[] = [
  {
    id: 'srv-1',
    name: 'Calibration & PCB Overhaul',
    price: 5000,
    category: 'Calibration',
    description: 'Complete transducer pressure calibration and printed circuit overhaul.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-2',
    name: 'Motherboard Circuit Repair & Chip Level Service',
    price: 4500,
    category: 'Hardware Repair',
    description: 'Diagnose and replace faulty micro-controllers, ICs, and smd capacitors.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-3',
    name: 'Display Panel & Touch Sensor Servicing',
    price: 3000,
    category: 'Display / UI',
    description: 'Repair ribbon cable, inverter board, and recalibrate capacitive touch overlay.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-4',
    name: 'Power Supply Unit (PSU) Repair & Overhaul',
    price: 2500,
    category: 'Power Supply',
    description: 'High voltage transformer check, bridge rectifier, and secondary voltage rails restoration.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-5',
    name: 'Sensor Calibration & Transducer Repair',
    price: 3500,
    category: 'Sensors',
    description: 'Optical, pressure, or thermal sensor zero-offset balancing and calibration.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-6',
    name: 'Ultrasonic Cleaning & Fluidics Flushing',
    price: 1800,
    category: 'Maintenance',
    description: 'De-clog internal fluid channels, peristaltic pump tubing, and ultrasonic chamber scrub.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-7',
    name: 'General Servicing & Full Diagnostics Check',
    price: 1200,
    category: 'General Servicing',
    description: 'Comprehensive electrical inspection, parameter testing, and dust cleaning.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'srv-8',
    name: 'Motor Drive Overhaul & Mechanical Tuning',
    price: 3500,
    category: 'Mechanical',
    description: 'Stepper motor gearing realignment, belt tensioning, and bearing lubrication.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const SETTING_KEY = 'service_catalog_items';

const readServicesFromDb = async (): Promise<ServiceCatalogItem[]> => {
  const setting = await prisma.systemSetting.findUnique({
    where: { key: SETTING_KEY },
  });

  if (!setting || !setting.value) {
    await prisma.systemSetting.upsert({
      where: { key: SETTING_KEY },
      update: { value: JSON.stringify(DEFAULT_SERVICES) },
      create: {
        key: SETTING_KEY,
        value: JSON.stringify(DEFAULT_SERVICES),
        description: 'Service List Catalog and Standard Service Charges',
      },
    });
    return DEFAULT_SERVICES;
  }

  try {
    const parsed = JSON.parse(setting.value);
    return Array.isArray(parsed) ? parsed : DEFAULT_SERVICES;
  } catch {
    return DEFAULT_SERVICES;
  }
};

const saveServicesToDb = async (services: ServiceCatalogItem[]): Promise<void> => {
  await prisma.systemSetting.upsert({
    where: { key: SETTING_KEY },
    update: { value: JSON.stringify(services) },
    create: {
      key: SETTING_KEY,
      value: JSON.stringify(services),
      description: 'Service List Catalog and Standard Service Charges',
    },
  });
};

export const getServices = async (_req: Request, res: Response): Promise<void> => {
  try {
    const services = await readServicesFromDb();
    res.status(200).json({
      success: true,
      data: services,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve services catalog',
      error: error.message,
    });
  }
};

export const createService = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, price, category, description } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({
        success: false,
        message: 'Service name is required',
      });
      return;
    }

    const numericPrice = Number(price);
    if (isNaN(numericPrice) || numericPrice < 0) {
      res.status(400).json({
        success: false,
        message: 'A valid service price is required (must be >= 0)',
      });
      return;
    }

    const currentServices = await readServicesFromDb();
    const newService: ServiceCatalogItem = {
      id: `srv-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: name.trim(),
      price: numericPrice,
      category: category ? String(category).trim() : 'General Service',
      description: description ? String(description).trim() : '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    currentServices.unshift(newService);
    await saveServicesToDb(currentServices);

    res.status(201).json({
      success: true,
      message: 'Service added successfully',
      data: newService,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Failed to create service',
      error: error.message,
    });
  }
};

export const updateService = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { name, price, category, description } = req.body;

    const currentServices = await readServicesFromDb();
    const index = currentServices.findIndex((s) => s.id === id);

    if (index === -1) {
      res.status(404).json({
        success: false,
        message: 'Service not found',
      });
      return;
    }

    const target = currentServices[index];
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ success: false, message: 'Service name cannot be empty' });
        return;
      }
      target.name = name.trim();
    }

    if (price !== undefined) {
      const numericPrice = Number(price);
      if (isNaN(numericPrice) || numericPrice < 0) {
        res.status(400).json({ success: false, message: 'A valid service price is required' });
        return;
      }
      target.price = numericPrice;
    }

    if (category !== undefined) {
      target.category = String(category).trim();
    }

    if (description !== undefined) {
      target.description = String(description).trim();
    }

    target.updatedAt = new Date().toISOString();
    currentServices[index] = target;

    await saveServicesToDb(currentServices);

    res.status(200).json({
      success: true,
      message: 'Service updated successfully',
      data: target,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Failed to update service',
      error: error.message,
    });
  }
};

export const deleteService = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const currentServices = await readServicesFromDb();
    const updatedServices = currentServices.filter((s) => s.id !== id);

    if (currentServices.length === updatedServices.length) {
      res.status(404).json({
        success: false,
        message: 'Service not found',
      });
      return;
    }

    await saveServicesToDb(updatedServices);

    res.status(200).json({
      success: true,
      message: 'Service deleted successfully',
      data: { id },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete service',
      error: error.message,
    });
  }
};
