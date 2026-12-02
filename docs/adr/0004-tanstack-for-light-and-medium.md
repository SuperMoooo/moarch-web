# TanStack Router and Start for the light and medium frameworks

Light is a Vite single-page app on TanStack Router and medium is TanStack
Start, rather than React Router 8 in data mode and framework mode. React Router
is more widely used and its framework mode has been stable longer (Start
reached 1.0 on 2026-10-13), but TanStack gives typed routes, links and search
params, and Start runs the same route files as the light app plus server
rendering, so moving an app's code from light to medium keeps its routes and
its data layer (TanStack Query) as they are.
