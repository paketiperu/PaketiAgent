import { google } from 'googleapis';
import { getEnv } from '../config/env.js';

export interface Product {
    Producto: string;
    Stock: number;
    Precio_Publico: number;
    Precio_Minimo_Negociable: number;
    Descripcion: string;
}

let inventoryCache: Product[] = [];
let lastSync = 0;

export async function sync_inventory(): Promise<Product[]> {
    // Simple cache, valid for 5 minutes
    if (Date.now() - lastSync < 5 * 60 * 1000 && inventoryCache.length > 0) {
        return inventoryCache;
    }

    const env = getEnv();

    try {
        const auth = new google.auth.GoogleAuth({
            scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
        });

        // Auth client will use Application Default Credentials if running on cloud
        // Or users can put their credentials in the environment
        const sheets = google.sheets({ version: 'v4', auth });

        // Assume data is in 'Hoja 1!A:E'
        const response = await sheets.spreadsheets.values.get({
            spreadsheetId: env.GOOGLE_SHEET_ID,
            range: 'Sheet1!A:E',
        });

        const rows = response.data.values;
        if (!rows || rows.length === 0) {
            console.log('No data found in Google Sheet.');
            return [];
        }

        const products: Product[] = [];
        // Skip header row
        for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            products.push({
                Producto: row[0] || '',
                Stock: parseInt(row[1] || '0', 10),
                Precio_Publico: parseFloat(row[2] || '0'),
                Precio_Minimo_Negociable: parseFloat(row[3] || '0'),
                Descripcion: row[4] || ''
            });
        }

        inventoryCache = products;
        lastSync = Date.now();
        return products;
    } catch (error) {
        console.error('Failed to sync google sheets inventory:', error);
        return inventoryCache; // return old cache if error
    }
}
