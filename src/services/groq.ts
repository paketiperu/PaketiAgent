import Groq from 'groq-sdk';
import { getEnv } from '../config/env.js';
import { PERUVIAN_SALES_PERSONA } from '../prompts/persona.js';
import { sync_inventory } from './googleSheets.js';
import { process_sale as db_process_sale } from './supabase.js';

let groqClient: Groq;

export function getGroq() {
    if (!groqClient) {
        const env = getEnv();
        groqClient = new Groq({
            apiKey: env.GROQ_API_KEY,
        });
    }
    return groqClient;
}

// Tool schemas
const tools = [
    {
        type: 'function',
        function: {
            name: 'sync_inventory',
            description: 'Obtiene el inventario actual de productos en tiempo real, incluyendo stock, precio público y precio mínimo negociable.',
            parameters: { type: 'object', properties: {} },
        },
    },
    {
        type: 'function',
        function: {
            name: 'negotiate_price',
            description: 'Calcula y valida si se le puede ofrecer un descuento al cliente por un producto específico.',
            parameters: {
                type: 'object',
                properties: {
                    producto: { type: 'string', description: 'Nombre del producto exacto según el inventario' },
                    precio_sugerido_cliente: { type: 'number', description: 'El precio que el cliente quiere pagar' }
                },
                required: ['producto', 'precio_sugerido_cliente']
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'process_sale',
            description: 'Registra la venta de un producto cuando el cliente ha aceptado el precio final y ha dado sus datos para la entrega.',
            parameters: {
                type: 'object',
                properties: {
                    producto: { type: 'string', description: 'Nombre del producto vendido' },
                    precio_final: { type: 'number', description: 'El precio final acordado con el cliente' },
                    datos_cliente: { type: 'string', description: 'Información del cliente (nombre, dirección, teléfono)' }
                },
                required: ['producto', 'precio_final', 'datos_cliente']
            },
        },
    }
];

export async function chatWithAgent(message: string, history: any[] = []): Promise<{ respuesta: string, systemContext?: string }> {
    const groq = getGroq();
    const messages: any[] = [
        { role: 'system', content: PERUVIAN_SALES_PERSONA },
        ...history,
        { role: 'user', content: message }
    ];

    let systemContext = ''; // Accumulates internal actions like "Sale processed" or "Inventory synced" to save in history

    try {
        const response = await groq.chat.completions.create({
            model: 'llama-3.3-70b-versatile',
            messages,
            // @ts-ignore
            tools,
            tool_choice: 'auto',
            max_tokens: 1024,
            temperature: 0.7
        });

        const responseMessage = response.choices[0].message;

        // Handle tool calls
        if (responseMessage.tool_calls) {
            messages.push({
                role: responseMessage.role,
                content: responseMessage.content || '',
                tool_calls: responseMessage.tool_calls
            });

            for (const toolCall of responseMessage.tool_calls) {
                const functionName = toolCall.function.name;
                const functionArgs = JSON.parse(toolCall.function.arguments);
                let functionResult = '';

                if (functionName === 'sync_inventory') {
                    const inventory = await sync_inventory();
                    functionResult = JSON.stringify(inventory);
                    systemContext += '[Inventario Sincronizado: Visto ' + inventory.length + ' productos] ';
                } else if (functionName === 'negotiate_price') {
                    const inventory = await sync_inventory();
                    const product = inventory.find(p => p.Producto.toLowerCase() === functionArgs.producto.toLowerCase());
                    if (!product) {
                        functionResult = 'Producto no encontrado en inventario.';
                    } else {
                        if (functionArgs.precio_sugerido_cliente >= product.Precio_Minimo_Negociable) {
                            functionResult = `El precio sugerido de ${functionArgs.precio_sugerido_cliente} es ACEPTABLE. El mínimo es ${product.Precio_Minimo_Negociable}. Puedes ofrecer un descuento hasta ${functionArgs.precio_sugerido_cliente} o negociar.`;
                        } else {
                            functionResult = `El precio sugerido de ${functionArgs.precio_sugerido_cliente} es RECHAZADO. El mínimo absoluto es ${product.Precio_Minimo_Negociable}. Nunca ofrezcas por debajo de eso.`;
                        }
                    }
                    systemContext += '[Negociacion Evaluada] ';
                } else if (functionName === 'process_sale') {
                    const success = await db_process_sale(functionArgs.producto, functionArgs.precio_final, functionArgs.datos_cliente);
                    if (success) {
                        functionResult = 'Venta registrada exitosamente en la base de datos. Pide la confirmación final al cliente para despedirte.';
                        systemContext += `[Venta Registrada - ${functionArgs.producto} a ${functionArgs.precio_final}] `;
                    } else {
                        functionResult = 'Error al registrar la venta. Por favor, intenta de nuevo más tarde.';
                    }
                }

                messages.push({
                    role: 'tool',
                    tool_call_id: toolCall.id,
                    name: functionName,
                    content: functionResult,
                });
            }

            // Second call to get the final response from model after tools
            const secondResponse = await groq.chat.completions.create({
                model: 'llama-3.3-70b-versatile',
                messages
            });
            return { respuesta: secondResponse.choices[0].message.content || 'Sin respuesta', systemContext };
        }

        return { respuesta: responseMessage.content || 'No pude procesar tu solicitud.', systemContext };

    } catch (error) {
        console.error('Groq API Error:', error);
        return { respuesta: 'Claro causita, dame un segundito que mi sistema está poco lento. ¿Me repites?' };
    }
}
