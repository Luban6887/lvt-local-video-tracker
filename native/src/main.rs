#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;

use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

mod server;

fn resolve_root() -> PathBuf {
    if let Ok(root) = std::env::var("LVT_ROOT") {
        return PathBuf::from(root);
    }
    let cwd = std::env::current_dir().unwrap_or_default();
    if cwd.join("data").join("library.json").exists() {
        return cwd;
    }
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|p| p.to_path_buf()))
        .unwrap_or(cwd)
}

fn point_in_triangle(px: f32, py: f32, a: (f32, f32), b: (f32, f32), c: (f32, f32)) -> bool {
    let sign = |p1: (f32, f32), p2: (f32, f32), p3: (f32, f32)| {
        (p1.0 - p3.0) * (p2.1 - p3.1) - (p2.0 - p3.0) * (p1.1 - p3.1)
    };
    let d1 = sign((px, py), a, b);
    let d2 = sign((px, py), b, c);
    let d3 = sign((px, py), c, a);
    let has_neg = d1 < 0.0 || d2 < 0.0 || d3 < 0.0;
    let has_pos = d1 > 0.0 || d2 > 0.0 || d3 > 0.0;
    !(has_neg && has_pos)
}

fn app_icon() -> tao::window::Icon {
    let size = 64i32;
    let mut rgba = Vec::with_capacity((size * size * 4) as usize);
    let c = 31.5f32;
    let r = 30.0f32;
    for y in 0..size {
        for x in 0..size {
            let dx = x as f32 - c;
            let dy = y as f32 - c;
            let dist = (dx * dx + dy * dy).sqrt();
            let alpha = ((r - dist).clamp(0.0, 1.0) * 255.0) as u8;
            let inside_tri = point_in_triangle(x as f32, y as f32, (23.0, 15.0), (23.0, 49.0), (48.0, 32.0));
            let (rr, gg, bb) = if inside_tri { (23u8, 16u8, 9u8) } else { (255u8, 169u8, 77u8) };
            rgba.extend_from_slice(&[rr, gg, bb, alpha]);
        }
    }
    tao::window::Icon::from_rgba(rgba, size as u32, size as u32).expect("icon")
}

fn main() -> wry::Result<()> {
    let root = resolve_root();
    let port = server::start(root);
    let url = format!("http://127.0.0.1:{port}/");

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("LVT - Local Video Tracker")
        .with_inner_size(tao::dpi::LogicalSize::new(1440.0, 900.0))
        .with_min_inner_size(tao::dpi::LogicalSize::new(900.0, 600.0))
        .with_window_icon(Some(app_icon()))
        .build(&event_loop)
        .expect("failed to create window");

    let _webview = WebViewBuilder::new().with_url(url).build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}
