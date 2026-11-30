"use client";

import { adminFields, caseLabel, caseOptions, inssLabel, inssOptions, maskCpf, maskRg, type AdminClientInput, type ClientInput, type Field, type FieldErrors } from "@/lib/clientes";
import { maskPhone } from '@/lib/phone';
import { BirthDateInput } from './birth-date-input';

export function ClientFields({ names, values, errors, onChange, prefix }: {
  names: Field[];
  values: ClientInput | AdminClientInput;
  errors: FieldErrors;
  onChange: (key: Field, value: string) => void;
  prefix: string;
}) {
  return names.map((key) => {
    const field = adminFields.find((candidate) => candidate.key === key)!;
    const id = `${prefix}-${key}`;
    if (key === 'acesso_meu_inss') return <div className="field field-wide" key={key}>
      <label htmlFor={id}>Acesso ao Meu INSS <span className="optional">Opcional</span></label>
      <p className="field-help" id={`${id}-help`}>Registre apenas a disponibilização do acesso. Não informe senhas ou credenciais.</p>
      <select id={id} name={key} value={'acesso_meu_inss' in values ? values.acesso_meu_inss : ''}
        aria-invalid={Boolean(errors[key])} aria-describedby={`${id}-help${errors[key] ? ` ${id}-error` : ''}`} onChange={e => onChange(key,e.target.value)}>
        <option value="">Não informado</option>{inssOptions.map(option => <option value={option} key={option}>{inssLabel[option]}</option>)}
      </select>
      {errors[key] && <p id={`${id}-error`} className="field-error">{errors[key]}</p>}
    </div>;
    if (key === "tipo_caso") return <fieldset className="case-options field-wide" key={key}
      aria-describedby={errors[key] ? `${id}-error` : undefined} aria-invalid={Boolean(errors[key])}>
      <legend>Tipo de caso jurídico {prefix === "cadastro" && <span className="required" aria-hidden="true">*</span>}</legend>
      <div className="radio-options">{caseOptions.map((option, index) => <label key={option}>
        <input id={index === 0 ? id : `${id}-${option}`} type="radio" name={id} value={option}
          checked={values[key] === option} required={prefix === "cadastro"} onChange={() => onChange(key, option)} />
        {caseLabel[option]}
      </label>)}</div>
      {errors[key] && <p id={`${id}-error`} className="field-error">{errors[key]}</p>}
    </fieldset>;
    const help = key === "caso_juridico" ? "Conte o que aconteceu, quando ocorreu e como o escritório pode ajudar. Inclua apenas informações necessárias ao atendimento." : key === "andamento_caso" ? "Registre as atualizações e o andamento do seu caso." : "";
    const control = {
      id, name: key, value: values[key], ...(field.limit === null ? {} : { maxLength: field.limit }), required: field.required,
      placeholder: field.placeholder, autoComplete: prefix === "cadastro" ? field.autocomplete : "off",
      "aria-invalid": errors[key] ? true : undefined,
      "aria-describedby": [help && `${id}-help`, errors[key] && `${id}-error`].filter(Boolean).join(" ") || undefined,
    };
    return <div key={key} className={`field${key === "caso_juridico" || key === "andamento_caso" || key === "endereco" ? " field-wide" : ""}`}>
      <label htmlFor={id}>{field.label} {field.required ? <span className="required" aria-hidden="true">*</span> : <span className="optional">Opcional</span>}</label>
      {help && <p id={`${id}-help`} className="field-help">{help}</p>}
      {key === 'data_nascimento' ? <BirthDateInput {...control} value={values[key]} onChange={value => onChange(key,value)} /> : key === "caso_juridico" || key === "andamento_caso"
        ? <textarea {...control} rows={6} onChange={(event) => onChange(key, event.target.value)} />
        : <input {...control} type={key === 'telefone' ? 'tel' : 'text'} inputMode={key === "cpf" ? "numeric" : key === 'telefone' ? 'tel' : undefined}
            onBlur={key === "rg" ? () => onChange(key, maskRg(values[key].trim())) : undefined}
            onChange={(event) => onChange(key, key === "cpf" ? maskCpf(event.target.value) : key === 'telefone' ? maskPhone(event.target.value) : event.target.value)} />}
      {errors[key] && <p id={`${id}-error`} className="field-error">{errors[key]}</p>}
    </div>;
  });
}

