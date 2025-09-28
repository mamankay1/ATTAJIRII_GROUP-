import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { User, Product } from '@/shared/types';

type Bindings = {
  DB: D1Database;
  MOCHA_USERS_SERVICE_API_KEY: string;
  MOCHA_USERS_SERVICE_API_URL: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Enable CORS for all routes
app.use('*', cors({
  origin: ['http://localhost:5173', 'https://attajirii.com'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// Middleware to add CORS headers for all responses
app.use('*', async (c, next) => {
  await next();
  c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
});

// Handle preflight requests
app.options('*', (c) => {
  return c.text('', 200);
});

// Health check endpoint
app.get('/api/health', (c) => {
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Simple in-memory admin session store (in production, use Redis or database)
const adminSessions = new Map<string, { userId: number; email: string; expiresAt: number }>();

// Helper function to generate session token
function generateSessionToken(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Helper function to verify admin session
function verifyAdminSession(sessionToken: string): { userId: number; email: string } | null {
  const session = adminSessions.get(sessionToken);
  if (!session || session.expiresAt < Date.now()) {
    if (session) {
      adminSessions.delete(sessionToken);
    }
    return null;
  }
  return { userId: session.userId, email: session.email };
}

// Admin authentication endpoints
app.post('/api/admin/login', zValidator('json', z.object({
  email: z.string().email(),
  password: z.string().min(1)
})), async (c) => {
  try {
    const { email, password } = c.req.valid('json');

    // Check if user exists and is admin
    const user = await c.env.DB.prepare(
      'SELECT * FROM users WHERE email = ? AND is_admin = TRUE'
    ).bind(email).first() as User | null;

    if (!user) {
      return c.json({ success: false, error: 'Invalid credentials or not an admin' }, 401);
    }

    // For demo purposes, accept any password for admin users
    // In production, you should hash and verify passwords properly
    if (password.length < 1) {
      return c.json({ success: false, error: 'Password is required' }, 401);
    }

    // Create admin session
    const sessionToken = generateSessionToken();
    const expiresAt = Date.now() + (24 * 60 * 60 * 1000); // 24 hours

    adminSessions.set(sessionToken, {
      userId: user.id,
      email: user.email,
      expiresAt
    });

    // Set session cookie
    c.header('Set-Cookie', `admin_session=${sessionToken}; HttpOnly; Path=/; Max-Age=86400; SameSite=Lax`);

    return c.json({ 
      success: true, 
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        is_admin: user.is_admin
      }
    });
  } catch (error) {
    console.error('Admin login error:', error);
    return c.json({ success: false, error: 'Login failed' }, 500);
  }
});

app.post('/api/admin/logout', async (c) => {
  try {
    const sessionToken = c.req.header('Cookie')?.split('admin_session=')[1]?.split(';')[0];
    
    if (sessionToken) {
      adminSessions.delete(sessionToken);
    }

    // Clear session cookie
    c.header('Set-Cookie', 'admin_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax');

    return c.json({ success: true, message: 'Logged out successfully' });
  } catch (error) {
    console.error('Admin logout error:', error);
    return c.json({ success: false, error: 'Logout failed' }, 500);
  }
});

app.get('/api/admin/me', async (c) => {
  try {
    const sessionToken = c.req.header('Cookie')?.split('admin_session=')[1]?.split(';')[0];
    
    if (!sessionToken) {
      return c.json({ success: false, error: 'No session token' }, 401);
    }

    const session = verifyAdminSession(sessionToken);
    if (!session) {
      return c.json({ success: false, error: 'Invalid or expired session' }, 401);
    }

    // Get current user data
    const user = await c.env.DB.prepare(
      'SELECT * FROM users WHERE id = ? AND is_admin = TRUE'
    ).bind(session.userId).first() as User | null;

    if (!user) {
      return c.json({ success: false, error: 'Admin user not found' }, 401);
    }

    return c.json({ 
      success: true, 
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        is_admin: user.is_admin
      }
    });
  } catch (error) {
    console.error('Admin me error:', error);
    return c.json({ success: false, error: 'Failed to get admin user' }, 500);
  }
});

// User endpoints
app.get('/api/user', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ success: false, error: 'No authorization token' }, 401);
    }

    const token = authHeader.substring(7);
    
    // Verify token with Users Service
    const response = await fetch(`${c.env.MOCHA_USERS_SERVICE_API_URL}/api/verify-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${c.env.MOCHA_USERS_SERVICE_API_KEY}`
      },
      body: JSON.stringify({ token })
    });

    if (!response.ok) {
      return c.json({ success: false, error: 'Invalid token' }, 401);
    }

    const responseData = await response.json() as { user: any };
    const authUser = responseData.user;

    // Get user from local database
    const user = await c.env.DB.prepare(
      'SELECT * FROM users WHERE email = ?'
    ).bind(authUser.email).first() as User | null;

    if (!user) {
      // Create user if they don't exist
      const newUser = await c.env.DB.prepare(`
        INSERT INTO users (email, name, is_admin, wallet_balance, created_at, updated_at)
        VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
        RETURNING *
      `).bind(
        authUser.email,
        authUser.name || authUser.email.split('@')[0],
        false,
        0
      ).first() as User;

      return c.json({ success: true, data: newUser });
    }

    return c.json({ success: true, data: user });
  } catch (error) {
    console.error('Get user error:', error);
    return c.json({ success: false, error: 'Failed to get user' }, 500);
  }
});

app.patch('/api/user', zValidator('json', z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  lga: z.string().optional(),
  pickup_center_id: z.number().nullable().optional(),
})), async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return c.json({ success: false, error: 'No authorization token' }, 401);
    }

    const token = authHeader.substring(7);
    const body = c.req.valid('json');
    
    // Verify token
    const response = await fetch(`${c.env.MOCHA_USERS_SERVICE_API_URL}/api/verify-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${c.env.MOCHA_USERS_SERVICE_API_KEY}`
      },
      body: JSON.stringify({ token })
    });

    if (!response.ok) {
      return c.json({ success: false, error: 'Invalid token' }, 401);
    }

    const responseData = await response.json() as { user: any };
    const authUser = responseData.user;

    // Update user
    const updatedUser = await c.env.DB.prepare(`
      UPDATE users 
      SET name = COALESCE(?, name),
          phone = COALESCE(?, phone),
          lga = COALESCE(?, lga),
          pickup_center_id = COALESCE(?, pickup_center_id),
          updated_at = datetime('now')
      WHERE email = ?
      RETURNING *
    `).bind(
      body.name,
      body.phone,
      body.lga,
      body.pickup_center_id,
      authUser.email
    ).first() as User;

    return c.json({ success: true, data: updatedUser });
  } catch (error) {
    console.error('Update user error:', error);
    return c.json({ success: false, error: 'Failed to update user' }, 500);
  }
});

// Product endpoints
app.get('/api/products', async (c) => {
  try {
    const products = await c.env.DB.prepare(
      'SELECT * FROM products WHERE is_available = TRUE ORDER BY created_at DESC'
    ).all();

    return c.json({ success: true, data: products.results });
  } catch (error) {
    console.error('Get products error:', error);
    return c.json({ success: false, error: 'Failed to fetch products' }, 500);
  }
});

app.get('/api/products/:id', async (c) => {
  try {
    const id = parseInt(c.req.param('id'));
    const product = await c.env.DB.prepare(
      'SELECT * FROM products WHERE id = ?'
    ).bind(id).first() as Product | null;

    if (!product) {
      return c.json({ success: false, error: 'Product not found' }, 404);
    }

    return c.json({ success: true, data: product });
  } catch (error) {
    console.error('Get product error:', error);
    return c.json({ success: false, error: 'Failed to fetch product' }, 500);
  }
});

// Admin product endpoints
app.get('/api/admin/products', requireAdminAuth, async (c) => {
  try {
    const products = await c.env.DB.prepare(
      'SELECT * FROM products ORDER BY created_at DESC'
    ).all();

    return c.json({ success: true, data: products.results });
  } catch (error) {
    console.error('Admin get products error:', error);
    return c.json({ success: false, error: 'Failed to fetch products' }, 500);
  }
});

app.post('/api/admin/products', requireAdminAuth, zValidator('json', z.object({
  name: z.string().min(1, 'Product name is required'),
  description: z.string().optional(),
  price: z.number().positive('Price must be positive'),
  stock_quantity: z.number().int().min(0, 'Stock quantity cannot be negative'),
  category: z.string().optional(),
  image_url: z.string().optional(),
  is_available: z.boolean().default(true),
  variantsGroupTag: z.string().optional()
})), async (c) => {
  try {
    const body = c.req.valid('json');

    const product = await c.env.DB.prepare(`
      INSERT INTO products (name, description, price, stock_quantity, category, image_url, is_available, variantsGroupTag, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      RETURNING *
    `).bind(
      body.name,
      body.description || null,
      body.price,
      body.stock_quantity,
      body.category || null,
      body.image_url || null,
      body.is_available,
      body.variantsGroupTag || null
    ).first() as Product;

    return c.json({ success: true, data: product });
  } catch (error) {
    console.error('Create product error:', error);
    return c.json({ success: false, error: 'Failed to create product' }, 500);
  }
});

app.patch('/api/admin/products/:id', requireAdminAuth, zValidator('json', z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  price: z.number().positive().optional(),
  stock_quantity: z.number().int().min(0).optional(),
  category: z.string().optional(),
  image_url: z.string().optional(),
  is_available: z.boolean().optional(),
  variantsGroupTag: z.string().optional()
})), async (c) => {
  try {
    const id = parseInt(c.req.param('id'));
    const body = c.req.valid('json');

    const product = await c.env.DB.prepare(`
      UPDATE products 
      SET name = COALESCE(?, name),
          description = COALESCE(?, description),
          price = COALESCE(?, price),
          stock_quantity = COALESCE(?, stock_quantity),
          category = COALESCE(?, category),
          image_url = COALESCE(?, image_url),
          is_available = COALESCE(?, is_available),
          variantsGroupTag = COALESCE(?, variantsGroupTag),
          updated_at = datetime('now')
      WHERE id = ?
      RETURNING *
    `).bind(
      body.name,
      body.description,
      body.price,
      body.stock_quantity,
      body.category,
      body.image_url,
      body.is_available,
      body.variantsGroupTag,
      id
    ).first() as Product;

    if (!product) {
      return c.json({ success: false, error: 'Product not found' }, 404);
    }

    return c.json({ success: true, data: product });
  } catch (error) {
    console.error('Update product error:', error);
    return c.json({ success: false, error: 'Failed to update product' }, 500);
  }
});

app.delete('/api/admin/products/:id', requireAdminAuth, async (c) => {
  try {
    const id = parseInt(c.req.param('id'));

    const result = await c.env.DB.prepare(
      'DELETE FROM products WHERE id = ?'
    ).bind(id).run();

    if (!result.success) {
      return c.json({ success: false, error: 'Product not found' }, 404);
    }

    return c.json({ success: true, message: 'Product deleted successfully' });
  } catch (error) {
    console.error('Delete product error:', error);
    return c.json({ success: false, error: 'Failed to delete product' }, 500);
  }
});

// Admin middleware
async function requireAdminAuth(c: any, next: any) {
  const sessionToken = c.req.header('Cookie')?.split('admin_session=')[1]?.split(';')[0];
  
  if (!sessionToken) {
    return c.json({ success: false, error: 'Admin authentication required' }, 401);
  }

  const session = verifyAdminSession(sessionToken);
  if (!session) {
    return c.json({ success: false, error: 'Invalid or expired admin session' }, 401);
  }

  // Verify user is still admin in database
  const user = await c.env.DB.prepare(
    'SELECT * FROM users WHERE id = ? AND is_admin = TRUE'
  ).bind(session.userId).first() as User | null;

  if (!user) {
    return c.json({ success: false, error: 'Admin access revoked' }, 401);
  }

  c.set('adminUser', user);
  await next();
}

// Pickup center endpoints
app.get('/api/pickup-centers', async (c) => {
  try {
    const centers = await c.env.DB.prepare(
      'SELECT * FROM pickup_centers WHERE is_active = TRUE ORDER BY name'
    ).all();

    return c.json({ success: true, data: centers.results });
  } catch (error) {
    console.error('Get pickup centers error:', error);
    return c.json({ success: false, error: 'Failed to fetch pickup centers' }, 500);
  }
});

// Admin endpoints
app.get('/api/admin/users', requireAdminAuth, async (c) => {
  try {
    const users = await c.env.DB.prepare(`
      SELECT u.*, pc.name as pickup_center_name 
      FROM users u 
      LEFT JOIN pickup_centers pc ON u.pickup_center_id = pc.id 
      ORDER BY u.created_at DESC
    `).all();

    return c.json({ success: true, data: users.results });
  } catch (error) {
    console.error('Admin get users error:', error);
    return c.json({ success: false, error: 'Failed to fetch users' }, 500);
  }
});

app.patch('/api/admin/users/:id', requireAdminAuth, zValidator('json', z.object({
  name: z.string().optional(),
  phone: z.string().optional(),
  lga: z.string().optional(),
  pickup_center_id: z.number().nullable().optional(),
  wallet_balance: z.number().optional(),
  is_admin: z.boolean().optional()
})), async (c) => {
  try {
    const id = parseInt(c.req.param('id'));
    const body = c.req.valid('json');

    const user = await c.env.DB.prepare(`
      UPDATE users 
      SET name = COALESCE(?, name),
          phone = COALESCE(?, phone),
          lga = COALESCE(?, lga),
          pickup_center_id = COALESCE(?, pickup_center_id),
          wallet_balance = COALESCE(?, wallet_balance),
          is_admin = COALESCE(?, is_admin),
          updated_at = datetime('now')
      WHERE id = ?
      RETURNING *
    `).bind(
      body.name,
      body.phone,
      body.lga,
      body.pickup_center_id,
      body.wallet_balance,
      body.is_admin,
      id
    ).first() as User;

    if (!user) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    return c.json({ success: true, data: user });
  } catch (error) {
    console.error('Update user error:', error);
    return c.json({ success: false, error: 'Failed to update user' }, 500);
  }
});

app.delete('/api/admin/users/:id', requireAdminAuth, async (c) => {
  try {
    const id = parseInt(c.req.param('id'));

    const result = await c.env.DB.prepare(
      'DELETE FROM users WHERE id = ?'
    ).bind(id).run();

    if (!result.success) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    return c.json({ success: true, message: 'User deleted successfully' });
  } catch (error) {
    console.error('Delete user error:', error);
    return c.json({ success: false, error: 'Failed to delete user' }, 500);
  }
});

// Order endpoints
app.get('/api/admin/orders', requireAdminAuth, async (c) => {
  try {
    const orders = await c.env.DB.prepare(`
      SELECT o.*, u.name as user_name, u.email as user_email, pc.name as pickup_center_name
      FROM orders o
      LEFT JOIN users u ON o.user_id = u.id
      LEFT JOIN pickup_centers pc ON o.pickup_center_id = pc.id
      ORDER BY o.created_at DESC
    `).all();

    return c.json({ success: true, data: orders.results });
  } catch (error) {
    console.error('Admin get orders error:', error);
    return c.json({ success: false, error: 'Failed to fetch orders' }, 500);
  }
});

export default app;
