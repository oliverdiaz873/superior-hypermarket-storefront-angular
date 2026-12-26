import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';
import { authErrorKey } from '../../utils/auth-error.util';

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  templateUrl: './register-page.component.html',
  styleUrl: './register-page.component.scss',
})
export class RegisterPageComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
    passwordConfirmation: ['', [Validators.required]],
  });

  readonly isSubmitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);

  private get isEs(): boolean {
    const lang = typeof this.translate.currentLang === 'function' ? this.translate.currentLang() : 'es';
    return (lang ?? 'es').startsWith('es');
  }

  get passwordToggleLabel(): string {
    if (this.showPassword()) {
      return this.isEs ? 'Ocultar contraseña' : 'Hide password';
    }
    return this.isEs ? 'Mostrar contraseña' : 'Show password';
  }

  get confirmPasswordToggleLabel(): string {
    if (this.showConfirmPassword()) {
      return this.isEs ? 'Ocultar contraseña' : 'Hide password';
    }
    return this.isEs ? 'Mostrar contraseña' : 'Show password';
  }

  get confirmLabel(): string {
    return this.isEs ? 'Confirmar contraseña' : 'Confirm password';
  }

  togglePassword(): void {
    this.showPassword.update((prev) => !prev);
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword.update((prev) => !prev);
  }

  getFieldError(controlName: 'name' | 'email' | 'password' | 'passwordConfirmation'): string {
    const control = this.form.get(controlName);
    if (!control || !control.touched || !control.errors) return '';
    if (control.errors['required']) {
      if (controlName === 'passwordConfirmation') {
        return this.isEs ? 'Confirma tu contraseña.' : 'Please confirm your password.';
      }
      return this.translate.instant(`auth.register.${controlName}_required`);
    }
    if (control.errors['email']) {
      return this.translate.instant('auth.register.email_invalid');
    }
    if (control.errors['minlength']) {
      return this.translate.instant(`auth.register.${controlName}_minlength`);
    }
    return '';
  }

  submit(): void {
    if (this.isSubmitting()) return;

    const raw = this.form.getRawValue();
    this.form.patchValue({ name: (raw.name ?? '').trim(), email: (raw.email ?? '').trim() });
    if (this.form.invalid) return;

    if (raw.password !== raw.passwordConfirmation) {
      this.submitError.set(
        this.isEs ? 'Las contraseñas no coinciden.' : 'Passwords do not match.',
      );
      return;
    }

    this.isSubmitting.set(true);
    this.submitError.set(null);

    const { name, email, password } = raw;

    this.auth.register({ name: name.trim(), email: email.trim(), password }).subscribe({
      next: () => {
        void this.router.navigateByUrl('/account');
      },
      error: (error: HttpErrorResponse) => {
        this.isSubmitting.set(false);
        this.submitError.set(this.translate.instant(authErrorKey(error)));
      },
    });
  }
}
