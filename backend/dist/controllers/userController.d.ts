import { Request, Response } from 'express';
export declare const getUsers: (req: Request, res: Response) => Promise<void>;
export declare const approveUser: (req: Request, res: Response) => Promise<void>;
export declare const rejectUser: (req: Request, res: Response) => Promise<void>;
export declare const pendingUser: (req: Request, res: Response) => Promise<void>;
export declare const deleteUser: (req: Request, res: Response) => Promise<void>;
export declare const sendNotification: (req: Request, res: Response) => Promise<void>;
export declare const getPreferences: (req: Request, res: Response) => Promise<void>;
export declare const updatePreferences: (req: Request, res: Response) => Promise<void>;
